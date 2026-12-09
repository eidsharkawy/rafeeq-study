import { requireChildAccess } from "@/lib/auth";
import { findBookByHash, bookLibraryId, warmBookCover } from "@/lib/homework-books";
import { linkBookCoverToFolder } from "@/lib/book-covers";
import { libraryIdForChild, getFolderOwnerChildId } from "@/lib/db";
import { isLibraryOwnerId } from "@/lib/grades";
import { requireMayAddSources } from "@/lib/source-access";
import { json } from "@/lib/homework-server";

/** Is this exact PDF already in the grade library? Used before uploading the original of an imported source. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const hash = (url.searchParams.get("hash") || "").toLowerCase();
  const folderId = url.searchParams.get("folderId") || "";
  if (!/^[a-f0-9]{64}$/.test(hash)) return json({ error: "بيانات غير صحيحة" }, 400);
  let lib: string | null;
  if (folderId) {
    const gate = await requireMayAddSources(folderId, request);
    if (gate.error) return gate.error;
    const owner = getFolderOwnerChildId(folderId);
    lib = owner && isLibraryOwnerId(owner) ? owner : libraryIdForChild(owner);
  } else {
    const { access, error } = await requireChildAccess(request);
    if (error) return error;
    lib = libraryIdForChild(access.childId);
  }
  const hit = lib ? findBookByHash(lib, hash) : null;
  // The exact PDF is already kept: still make it the subject folder's cover.
  if (hit && folderId && bookLibraryId(hit) === lib) {
    linkBookCoverToFolder(folderId, hit.id);
    warmBookCover(hit);
  }
  return json({ exists: Boolean(hit && bookLibraryId(hit) === lib), id: hit?.id || null });
}
