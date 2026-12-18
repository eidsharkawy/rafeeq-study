import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { APPEARANCE_OPTIONS, type AppearanceKey } from "../child-profile-core";

const root = path.join(process.cwd(), "game3d", "scripts");
const read = (f: string) => fs.readFileSync(path.join(root, f), "utf8");

describe("Godot courtyard students + editor (phases 2/3 source contract)", () => {
  it("Godot appearance catalog mirrors the TS catalog ids and colors", () => {
    const gd = read("appearance_catalog.gd");
    for (const [field, options] of Object.entries(APPEARANCE_OPTIONS)) {
      expect(gd).toContain(`"${field}"`);
      for (const opt of options) {
        expect(gd, `${field}:${opt.id}`).toContain(`"${opt.id}"`);
        expect(gd, `${field}:${opt.id} color`).toContain(opt.color.replace("#", "").toUpperCase());
        if (opt.color2) {
          expect(gd, `${field}:${opt.id} color2`).toContain(opt.color2.replace("#", "").toUpperCase());
        }
      }
    }
    const fields = Object.keys(APPEARANCE_OPTIONS) as AppearanceKey[];
    expect(fields).toEqual(["skinTone", "hairStyle", "hairColor", "eyes", "glasses", "outfit"]);
  });

  it("courtyard builds real siblings (capped), not the old fixed classmates", () => {
    const golden = read("golden_slice.gd");
    expect(golden).toContain("_apply_family");
    expect(golden).toContain("StudentNPC.new()");
    expect(golden).toContain("MAX_SIBLING_NPCS := 8");
    expect(golden).toContain("_player.apply_student(player_data, _bold)");
    // Fixed classmate specs are gone; teachers stay
    expect(golden).not.toContain('["نورة", Vector3(6.6');
    expect(golden).not.toContain('["مريم", Vector3(8.6');
    expect(golden).toContain("أستاذ كريم");
    expect(golden).toContain("أستاذة سلمى");
    // QA state exposes siblings/appearance for device verification
    expect(golden).toContain('"siblings"');
    expect(golden).toContain('"playerAppearance"');
    expect(golden).toContain('"editorOpen"');
  });

  it("student NPC + player share the procedural builder with age-band size", () => {
    const npc = read("student_npc.gd");
    const player = read("player_controller.gd");
    const builder = read("character_builder.gd");
    expect(npc).toContain("CharacterBuilder.build");
    expect(npc).toContain("scale_for_age_band");
    expect(npc).toContain("مستوى %d");
    expect(player).toContain("func apply_student");
    expect(player).toContain("CharacterBuilder.build");
    expect(player).toContain("scale_for_age_band(student_age_band)");
    for (const style of ["spiky", "curly", "long", "ponytail", "bun"]) {
      expect(builder).toContain(`"${style}"`);
    }
    expect(builder).toContain("# short"); // default branch
    for (const glasses of ["sunglasses"]) {
      expect(builder).toContain(`"${glasses}"`);
    }
  });

  it("in-game editor previews live, saves via API, reverts on failure", () => {
    const golden = read("golden_slice.gd");
    const api = read("api_client.gd");
    expect(golden).toContain("_open_appearance_editor");
    expect(golden).toContain("_pick_appearance");
    expect(golden).toContain("save_appearance");
    expect(golden).toContain("ارجع للساحة الأول عشان تعدّل شكلك");
    expect(api).toContain('"/api/children/me"');
    expect(api).toContain("METHOD_PATCH");
    // Demo family is labelled demo data, never a real child
    expect(api).toContain("DEMO_FAMILY");
    expect(api).toContain('"family": DEMO_FAMILY.duplicate(true)');
  });

  it("old school player also wears the saved appearance", () => {
    const main = read("main.gd");
    expect(main).toContain("_player.apply_student(player_data)");
  });
});
