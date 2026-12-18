import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";

export const dynamic = "force-dynamic";

// The build this server process is running, read from the BUILD_ID
// file Next wrote during `next build`. BuildUpdateGuard compares it
// with the id baked into the client bundle; a mismatch means the tab
// is on an older deploy and reloads itself onto the current build.
export async function GET() {
  let buildId = "";
  try {
    buildId = fs.readFileSync(path.join(process.cwd(), ".next", "BUILD_ID"), "utf8").trim();
  } catch {
    buildId = "";
  }
  return NextResponse.json(
    { buildId },
    { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
  );
}
