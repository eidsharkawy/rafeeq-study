import { describe, expect, it } from "vitest";
import { isPublicAuthRoute, shouldShowTeacherEntry } from "../public-routes";
import { CHILD_AVATAR_OPTIONS, isKnownChildAvatar, resolveChildAvatar } from "../child-avatars";

describe("public routes and teacher-classes entry visibility", () => {
  it("hides the teacher entry when teacher-classes flag is off and shows it when on", () => {
    expect(shouldShowTeacherEntry(false)).toBe(false);
    expect(shouldShowTeacherEntry(true)).toBe(true);
  });

  it("treats /teacher as a public auth route so clicking «للمدرسين» reaches teacher login instead of student login", () => {
    expect(isPublicAuthRoute("/teacher")).toBe(true);
    expect(isPublicAuthRoute("/teacher?authError=pending_approval")).toBe(true);
    expect(isPublicAuthRoute("/parent")).toBe(true);
    expect(isPublicAuthRoute("/login")).toBe(true);
    expect(isPublicAuthRoute("/privacy")).toBe(true);
    expect(isPublicAuthRoute("/terms")).toBe(true);
    expect(isPublicAuthRoute("/delete-account")).toBe(true);
    expect(isPublicAuthRoute("/offline")).toBe(true);
  });

  it("keeps student app routes protected behind the login gate", () => {
    expect(isPublicAuthRoute("/")).toBe(false);
    expect(isPublicAuthRoute("/store")).toBe(false);
    expect(isPublicAuthRoute("/library")).toBe(false);
    expect(isPublicAuthRoute("/discover")).toBe(false);
    expect(isPublicAuthRoute(null)).toBe(false);
  });
});

describe("Rafiq-world child avatars (backward compatible with stored lion)", () => {
  it("preserves stored lion value '🦁' and resolves it to the Rafiq-world lion avatar", () => {
    const lion = resolveChildAvatar("🦁");
    expect(lion.kind).toBe("lion");
    expect(lion.value).toBe("🦁");
    expect(isKnownChildAvatar("🦁")).toBe(true);
  });

  it("includes Rafiq and Rafiqa family options alongside all legacy stored avatars", () => {
    const kinds = new Set(CHILD_AVATAR_OPTIONS.map((o) => o.kind));
    expect(kinds.has("lion")).toBe(true);
    expect(kinds.has("rafiq")).toBe(true);
    expect(kinds.has("rafiqa")).toBe(true);
    expect(resolveChildAvatar("rafiq").kind).toBe("rafiq");
    expect(resolveChildAvatar("rafiqa").kind).toBe("rafiqa");
  });

  it("falls back sensibly when stored value is empty or unknown", () => {
    expect(resolveChildAvatar("").kind).toBe("lion");
    expect(resolveChildAvatar(null).kind).toBe("lion");
    expect(resolveChildAvatar("custom-emoji").kind).toBe("lion");
    expect(isKnownChildAvatar("custom-emoji")).toBe(false);
  });
});
