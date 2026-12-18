import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-authsec-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, afterEach, describe, expect, it } from "vitest";
import { cookieSecure } from "../auth";
import { closeDb, getDb, upsertGoogleParent } from "../db";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient file lock
  }
});

const ENV_KEYS = ["NODE_ENV", "COOKIE_SECURE", "OWNER_EMAIL"] as const;
const env = process.env as Record<string, string | undefined>;
const saved: Record<string, string | undefined> = {};
for (const k of ENV_KEYS) saved[k] = process.env[k];
afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete env[k];
    else env[k] = saved[k];
  }
});

describe("cookieSecure (audit B2)", () => {
  it("is Secure in production by default when COOKIE_SECURE is absent", () => {
    env.NODE_ENV = "production";
    delete env.COOKIE_SECURE;
    expect(cookieSecure()).toBe(true);
  });

  it("honours an explicit COOKIE_SECURE=false opt-out only", () => {
    env.NODE_ENV = "production";
    env.COOKIE_SECURE = "false";
    expect(cookieSecure()).toBe(false);
    env.COOKIE_SECURE = "true";
    expect(cookieSecure()).toBe(true);
  });

  it("stays non-secure outside production (local http dev)", () => {
    env.NODE_ENV = "development";
    delete env.COOKIE_SECURE;
    expect(cookieSecure()).toBe(false);
  });
});

describe("upsertGoogleParent owner linking (audit A1)", () => {
  it("never promotes the first Google sign-in to owner when OWNER_EMAIL is unset", () => {
    delete env.OWNER_EMAIL;
    getDb(); // schema + seeded unclaimed 'parent-owner' row
    const res = upsertGoogleParent({
      googleSub: "sub-stranger-1",
      email: "stranger@example.com",
      name: "غريب",
      avatarUrl: "",
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.parent.role).not.toBe("owner");
      expect(res.parent.id).not.toBe("parent-owner");
      expect(res.parent.status).toBe("pending");
    }
    const ownerRow = getDb()
      .prepare("SELECT google_sub FROM parents WHERE id = 'parent-owner'")
      .get() as { google_sub: string | null };
    expect(ownerRow.google_sub).toBeNull();
  });

  it("links the owner slot only to the configured OWNER_EMAIL", () => {
    env.OWNER_EMAIL = "boss@example.com";
    const res = upsertGoogleParent({
      googleSub: "sub-boss-1",
      email: "boss@example.com",
      name: "المالك",
      avatarUrl: "",
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.parent.id).toBe("parent-owner");
      expect(res.parent.role).toBe("owner");
    }
  });
});
