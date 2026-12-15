import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  attachActiveChildCookie,
  attachParentSessionCookie,
  clearOAuthStateCookie,
  clearStudentSessionCookie,
  getAppBaseUrl,
  isGoogleOAuthConfigured,
  OAUTH_STATE_COOKIE_NAME,
  verifyOAuthStateToken,
} from "@/lib/auth";
import { resolveChildId, upsertGoogleParent } from "@/lib/db";

function redirectWithCleanup(url: string) {
  const res = NextResponse.redirect(url, 302);
  clearOAuthStateCookie(res);
  return res;
}

export async function GET(request: Request) {
  const baseUrl = getAppBaseUrl(request);

  if (!isGoogleOAuthConfigured()) {
    return redirectWithCleanup(`${baseUrl}/parent?authError=google_not_configured`);
  }

  const { searchParams } = new URL(request.url);
  const oauthError = searchParams.get("error");
  if (oauthError) {
    return redirectWithCleanup(`${baseUrl}/parent?authError=oauth_failed`);
  }

  const code = (searchParams.get("code") || "").trim();
  const returnedState = (searchParams.get("state") || "").trim();
  const cookieStore = await cookies();
  const stateToken = cookieStore.get(OAUTH_STATE_COOKIE_NAME)?.value;
  const parsedState = verifyOAuthStateToken(stateToken);

  if (!code || !returnedState || !parsedState || parsedState.state !== returnedState) {
    return redirectWithCleanup(`${baseUrl}/parent?authError=oauth_failed`);
  }

  try {
    const redirectUri = `${baseUrl}/api/auth/google/callback`;
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
        client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
        code_verifier: parsedState.codeVerifier,
      }),
    });

    if (!tokenRes.ok) {
      return redirectWithCleanup(`${baseUrl}/parent?authError=oauth_failed`);
    }

    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      return redirectWithCleanup(`${baseUrl}/parent?authError=oauth_failed`);
    }

    const userRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });

    if (!userRes.ok) {
      return redirectWithCleanup(`${baseUrl}/parent?authError=oauth_failed`);
    }

    const userInfo = (await userRes.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
      picture?: string;
    };

    if (!userInfo.sub || !userInfo.email || userInfo.email_verified === false) {
      return redirectWithCleanup(`${baseUrl}/parent?authError=oauth_failed`);
    }

    const result = upsertGoogleParent({
      googleSub: userInfo.sub,
      email: userInfo.email,
      name: userInfo.name || "",
      avatarUrl: userInfo.picture || "",
    });

    if (!result.ok) {
      return redirectWithCleanup(`${baseUrl}/parent?authError=account_disabled`);
    }

    if (result.parent.status === "pending") {
      const pendingPath =
        result.parent.role === "teacher" ? "/teacher?authError=pending_approval" : "/parent?authError=pending_approval";
      const pendingRes = redirectWithCleanup(`${baseUrl}${pendingPath}`);
      clearStudentSessionCookie(pendingRes);
      return pendingRes;
    }

    const isTeacher = result.parent.role === "teacher";
    const res = NextResponse.redirect(`${baseUrl}${isTeacher ? "/teacher" : "/parent"}`, 302);
    clearOAuthStateCookie(res);
    clearStudentSessionCookie(res);
    attachParentSessionCookie(res, result.parent.id);

    if (!isTeacher) {
      const firstChildId = resolveChildId(null, result.parent.id);
      if (firstChildId) {
        attachActiveChildCookie(res, firstChildId);
      }
    }

    return res;
  } catch {
    return redirectWithCleanup(`${baseUrl}/parent?authError=oauth_failed`);
  }
}
