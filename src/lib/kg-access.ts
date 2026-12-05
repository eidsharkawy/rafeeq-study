import { NextResponse } from "next/server";
import { requireParentSession, resolveChildAccess, type ChildAccessContext } from "./auth";
import { libraryIdForChild } from "./db";
import {
  isKgLibrary,
  kgEnabledFor,
  kgEnabledForChild,
  kgForEveryone,
} from "./kg";
import type { KgLibraryId } from "./kg-engine";
import type { ParentAccount } from "./types";

export async function requireKgParent(): Promise<{
  parent: ParentAccount | null;
  error: NextResponse | null;
}> {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return { parent: null, error };
  if (!kgEnabledFor(parent)) {
    return { parent: null, error: NextResponse.json({ error: "غير موجود" }, { status: 404 }) };
  }
  return { parent, error: null };
}

/**
 * Student (KG1/KG2 only) or parent/owner previewing KG.
 * - Flag off: owner & owner's KG children only; everyone else gets 404.
 * - Flag on: KG1/KG2 students see only their own grade library; other grades still get 404.
 * - Parents are read-only previewers (403 on write).
 */
export async function requireKgAccess(
  request: Request,
  opts: { write: boolean }
): Promise<{
  access: ChildAccessContext;
  libraryId: KgLibraryId;
  error: NextResponse | null;
}> {
  const access = await resolveChildAccess(request);
  if (!access.isParent && !access.isStudent) {
    return {
      access,
      libraryId: "lib:kg1",
      error: NextResponse.json(
        { error: "يجب تسجيل دخول الطالب أولاً", loginRequired: true },
        { status: 401 }
      ),
    };
  }

  if (access.isStudent) {
    if (!kgEnabledForChild(access.childId)) {
      return {
        access,
        libraryId: "lib:kg1",
        error: NextResponse.json({ error: "غير موجود" }, { status: 404 }),
      };
    }
    const lib = libraryIdForChild(access.childId);
    if (!isKgLibrary(lib)) {
      return {
        access,
        libraryId: "lib:kg1",
        error: NextResponse.json({ error: "غير موجود" }, { status: 404 }),
      };
    }
    return { access, libraryId: lib, error: null };
  }

  // Parent browsing / preview
  if (!access.isOwner && !kgForEveryone()) {
    return {
      access,
      libraryId: "lib:kg1",
      error: NextResponse.json({ error: "غير موجود" }, { status: 404 }),
    };
  }

  if (opts.write) {
    return {
      access,
      libraryId: "lib:kg1",
      error: NextResponse.json(
        { error: "تسجيل التقدم متاح من حساب الطالب فقط" },
        { status: 403 }
      ),
    };
  }

  const { searchParams } = new URL(request.url);
  const requestedLib = (searchParams.get("library") || "").trim();
  if (isKgLibrary(requestedLib)) {
    return { access, libraryId: requestedLib, error: null };
  }
  const activeLib = access.childId ? libraryIdForChild(access.childId) : null;
  return {
    access,
    libraryId: isKgLibrary(activeLib) ? activeLib : "lib:kg1",
    error: null,
  };
}
