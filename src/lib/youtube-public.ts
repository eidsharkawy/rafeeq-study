import type { ChildAccessContext } from "./auth";
import type { YoutubeImportRow } from "./youtube-jobs";

export function toPublicImport(row: YoutubeImportRow, access: ChildAccessContext) {
  const mine = access.isParent || (access.isStudent && access.childId === row.added_by);
  return {
    id: row.id,
    folder_id: row.folder_id,
    url: row.url,
    title: row.title,
    status: row.status,
    stage: row.stage,
    method: row.method,
    error: row.error,
    can_manage: mine,
    created_at: row.created_at,
  };
}
