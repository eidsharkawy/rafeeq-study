extends RefCounted
class_name AppearanceCatalog

## Procedural appearance catalog (phases 2+3) — mirror of
## src/lib/child-profile-core.ts APPEARANCE_OPTIONS. Ids arrive from the
## server (children.appearance_json); colors/options must stay in sync
## with the site editor. Unknown ids resolve to gender defaults.

const FIELDS: Array[String] = ["skinTone", "hairStyle", "hairColor", "eyes", "glasses", "outfit"]

const FIELD_LABELS := {
	"skinTone": "لون البشرة",
	"hairStyle": "شكل الشعر",
	"hairColor": "لون الشعر",
	"eyes": "لون العيون",
	"glasses": "النظارة",
	"outfit": "الزي",
}

# field -> Array of [id, label_ar, color_hex, color2_hex]
const OPTIONS := {
	"skinTone": [
		["fair", "فاتحة", "F6D7B8", ""],
		["light", "قمحية فاتحة", "EFC39A", ""],
		["medium", "قمحية", "DDA26F", ""],
		["tan", "سمراء", "B97A4A", ""],
		["deep", "سمراء غامقة", "8A5A33", ""],
	],
	"hairStyle": [
		["short", "قصير", "3B2A20", ""],
		["spiky", "واقف", "3B2A20", ""],
		["curly", "كيرلي", "3B2A20", ""],
		["long", "طويل", "3B2A20", ""],
		["ponytail", "ذيل حصان", "3B2A20", ""],
		["bun", "كعكة", "3B2A20", ""],
	],
	"hairColor": [
		["black", "أسود", "241A14", ""],
		["brown", "بني", "5A3A22", ""],
		["light-brown", "بني فاتح", "8A5A33", ""],
		["blond", "أشقر", "D9A94A", ""],
		["red", "أحمر", "B44A26", ""],
		["blue", "أزرق مرح", "2B6CB0", ""],
		["purple", "بنفسجي مرح", "7A4FB5", ""],
	],
	"eyes": [
		["brown", "بنية", "4A2E1B", ""],
		["black", "سوداء", "1C1A18", ""],
		["hazel", "عسلية", "8A6A2F", ""],
		["green", "خضراء", "2F7D4F", ""],
		["blue", "زرقاء", "2B6CB0", ""],
	],
	"glasses": [
		["none", "من غير نظارة", "E4D9C8", ""],
		["round", "نظارة دائرية", "333A45", ""],
		["square", "نظارة مربعة", "7A4FB5", ""],
		["sunglasses", "نظارة شمس", "1C1A18", ""],
	],
	"outfit": [
		["teal", "أخضر رفيق", "14806E", "263D5C"],
		["coral", "مرجاني", "E86A5A", "7A4FB5"],
		["blue", "أزرق", "2B6CB0", "263D5C"],
		["purple", "بنفسجي", "7A4FB5", "E86A5A"],
		["pink", "وردي", "E88BB0", "7A4FB5"],
		["yellow", "أصفر الشمس", "E6A817", "14806E"],
		["red", "أحمر", "C93B3B", "263D5C"],
		["green", "أخضر فاتح", "4CAF6D", "5A3A22"],
	],
}


static func defaults_for_gender(gender: String) -> Dictionary:
	if gender == "girl":
		return {
			"skinTone": "light", "hairStyle": "long", "hairColor": "black",
			"eyes": "brown", "glasses": "none", "outfit": "coral",
		}
	return {
		"skinTone": "light", "hairStyle": "short", "hairColor": "black",
		"eyes": "brown", "glasses": "none", "outfit": "teal",
	}


static func is_valid_id(field: String, id: String) -> bool:
	for opt in OPTIONS.get(field, []):
		if str(opt[0]) == id:
			return true
	return false


## Fill every field with a valid catalog id (stored value or gender default).
static func resolve(appearance: Variant, gender: String) -> Dictionary:
	var out := defaults_for_gender(gender)
	if typeof(appearance) == TYPE_DICTIONARY:
		for field in FIELDS:
			var v := str((appearance as Dictionary).get(field, ""))
			if v != "" and is_valid_id(field, v):
				out[field] = v
	return out


static func option_color(field: String, id: String, secondary: bool = false) -> Color:
	for opt in OPTIONS.get(field, []):
		if str(opt[0]) == id:
			var hex := str(opt[3]) if secondary and str(opt[3]) != "" else str(opt[2])
			return Color.html(hex)
	return Color.WHITE


static func scale_for_age_band(band: String) -> float:
	match band:
		"small":
			return 0.78
		"large":
			return 1.06
		_:
			return 0.93
