import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { attachOAuthStateCookie, getAppBaseUrl, isGoogleOAuthConfigured } from "@/lib/auth";

export async function GET(request: Request) {
  const baseUrl = getAppBaseUrl(request);

  if (!isGoogleOAuthConfigured()) {
    return NextResponse.redirect(`${baseUrl}/parent?authError=google_not_configured`, 302);
  }

  const state = crypto.randomBytes(24).toString("hex");
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = crypto
    .createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");

  const redirectUri = `${baseUrl}/api/auth/google/callback`;
  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", process.env.GOOGLE_CLIENT_ID!.trim());
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "openid email profile");
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("code_challenge", codeChallenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("prompt", "select_account");

  const res = NextResponse.redirect(authUrl.toString(), 302);
  attachOAuthStateCookie(res, state, codeVerifier);
  return res;
}
