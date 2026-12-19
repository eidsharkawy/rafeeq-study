extends Node3D
class_name WorldBuilder

## Procedurally generates the stylized Rafiq 3D School + Connected Outdoor Games Yard:
## - Round 4 HDR visual polish: ACES tonemapping + brightness/contrast/saturation adjustments,
##   warm/cool sky-hemisphere ambient balance, tuned soft directional shadows, light outdoor fog,
##   quality-gated bloom/glow + additive fake-bloom halos (sun, windows, light panels),
##   fake sunlit light shafts through south & classroom windows (Medium/High), floor/wall AO strips,
##   richer procedural materials (speckled terrazzo, grained wood planks, subtle plaster bump,
##   woven rug, brushed metallic lockers, fresnel-ish glass, textured bark & 5-cluster MultiMesh trees,
##   quality-gated instanced yard grass tufts & flowers, softer clouds).
## - Zone visibility culling + shadow-caster reduction + MultiMesh instancing preserve strict draw-call budgets.

const GAME_STATIONS := [
	{
		"title": "صياد الكلمات",
		"href": "/play/all-words/word-catch",
		"desc": "اصطد البالون الصح قبل ما يطير",
		"color": Color(0.77, 0.29, 0.13),
		"icon": "balloon",
	},
	{
		"title": "لعبة الذاكرة",
		"href": "/play/all-words/memory-flip",
		"desc": "اقلب البطاقات وطابق الكلمة بمعناها",
		"color": Color(0.48, 0.31, 0.71),
		"icon": "cards",
	},
	{
		"title": "سباق البطل",
		"href": "/play/all-words/sentence-hero",
		"desc": "اسبق المنافس بشخصيتك المختارة",
		"color": Color(0.08, 0.42, 0.37),
		"icon": "trophy",
	},
	{
		"title": "اسمع واختار",
		"href": "/play/all-words/listen-pick",
		"desc": "اسمع النطق الإنجليزي واختار المعنى",
		"color": Color(0.14, 0.34, 0.65),
		"icon": "speaker",
	},
	{
		"title": "توصيل الكلمات",
		"href": "/play/all-words/match-pairs",
		"desc": "وصّل كل كلمة إنجليزية بمعناها",
		"color": Color(0.68, 0.46, 0.09),
		"icon": "pairs",
	},
	{
		"title": "رتّب الحروف",
		"href": "/play/all-words/spell-builder",
		"desc": "ركّب حروف الكلمة الإنجليزية صح",
		"color": Color(0.72, 0.36, 0.22),
		"icon": "blocks",
	},
	{
		"title": "تحدي الكلمات في دقيقة",
		"href": "/word-sprint",
		"desc": "كام كلمة تقدر تحلها في ٦٠ ثانية؟",
		"color": Color(0.48, 0.31, 0.71),
		"icon": "timer",
	},
	{
		"title": "مغامرة رفيق",
		"href": "/adventure",
		"desc": "قصة تفاعلية بأبواب تتفتح بإجاباتك",
		"color": Color(0.77, 0.29, 0.13),
		"icon": "compass",
	},
	{
		"title": "خريطة الكنز",
		"href": "/treasure-map",
		"desc": "اجمع مفاتيح الجزر وافتح صندوق الكنز",
		"color": Color(0.08, 0.42, 0.37),
		"icon": "chest",
	},
	{
		"title": "المعمل التفاعلي",
		"href": "/virtual-lab",
		"desc": "اسحب الأدوات وجرّب التفاعلات العلمية بنفسك",
		"color": Color(0.14, 0.34, 0.65),
		"icon": "flask",
	},
	{
		"title": "تحدي أخ مباشر",
		"href": "/duel",
		"desc": "نافس أخوك في نفس الأسئلة في نفس الوقت",
		"color": Color(0.48, 0.31, 0.71),
		"icon": "swords",
	},
	{
		"title": "تحدي العيلة المباشر",
		"href": "/family-live",
		"desc": "مسابقة جماعية لبابا وماما والأولاد",
		"color": Color(0.60, 0.42, 0.09),
		"icon": "family",
	},
	{
		"title": "تحدي جدول الضرب",
		"href": "/times-tables",
		"desc": "تدريب سريع ومعركة مع جدول الضرب",
		"color": Color(0.08, 0.42, 0.37),
		"icon": "multiply",
	},
]

const ZONE_HIDE_YARD_X := 8.0
const ZONE_HIDE_SCHOOL_X := 16.0

var doors: Array[SchoolDoor] = []
var teachers: Array[TeacherNPC] = []
var stations: Array[GameStation] = []
var soccer_ball: SoccerBall
var sun_light: DirectionalLight3D
var world_env: WorldEnvironment
var school_interior_visible: bool = true
var yard_detail_visible: bool = true

var _school_interior_root: Node3D
var _yard_detail_root: Node3D
var _door_sign_labels: Array[Label3D] = []
var _board_title_labels: Array[Label3D] = []
var _board_line_labels: Array = [] # per classroom: [line1 Label3D, line2 Label3D]
var subject_portals: Array[Dictionary] = []
var _portal_roots: Array[Node3D] = []
var _portal_wall_root: Node3D = null
var _portal_wall_mats: Dictionary = {}
var _portal_door_states: Array[Dictionary] = [] # per portal: {pivot, angle, target}
var _clouds: Array[Node3D] = []
var _font: Font
var _bold_font: Font
var _contact_shadow_mat: StandardMaterial3D
var _ao_strip_mat: StandardMaterial3D
var _wood_prop_mat: StandardMaterial3D
var _wood_dark_mat: StandardMaterial3D
var _wall_normal_tex: ImageTexture
var _wood_normal_tex: ImageTexture
var _stone_normal_tex: ImageTexture
var _locker_tex: ImageTexture
var _ball_obstacles: Array[Rect2] = []

# Quality-gated visual roots / nodes (hidden on Low, active on Medium/High)
var _quality_fx_nodes: Array[Node3D] = []
var _yard_grass_mmi: MultiMeshInstance3D = null
var _yard_flowers_mmi: MultiMeshInstance3D = null
var _yard_grass_total: int = 0
var _yard_flowers_total: int = 0
var _glow_active: bool = false
var _current_quality: int = 1


func build_school(font: Font, bold_font: Font) -> void:
	_font = font
	_bold_font = bold_font
	_init_shared_procedural_textures()

	_school_interior_root = Node3D.new()
	_school_interior_root.name = "SchoolInterior"
	add_child(_school_interior_root)

	_yard_detail_root = Node3D.new()
	_yard_detail_root.name = "YardDetail"
	add_child(_yard_detail_root)

	_setup_lighting_and_sky()
	_build_exterior_lawn_and_sky_props()
	_build_floors_and_ceilings()
	_build_walls_and_windows()
	_build_doors_and_signs()
	_build_corridor_props()
	_build_classroom(0, -6.0, Color(0.08, 0.48, 0.42), Color(0.95, 0.72, 0.14), "فصل ١", "أستاذ كريم", "male")
	_build_classroom(1, 6.0, Color(0.84, 0.38, 0.24), Color(0.10, 0.54, 0.46), "فصل ٢", "أستاذة سلمى", "female")
	_build_south_wing()
	_build_games_yard()
	apply_quality_visuals(_current_quality)


func is_glow_enabled() -> bool:
	return _glow_active


func get_classroom_aim_anchor(classroom_idx: int) -> Dictionary:
	var idx := clampi(classroom_idx, 0, 1)
	var center_x := -6.0 if idx == 0 else 6.0
	var side_sign := 1.0 if idx == 0 else -1.0
	var board_x := center_x + 0.95 * side_sign
	var teacher_x := center_x - 2.15 * side_sign
	return {
		"classroom_index": idx,
		"center_x": center_x,
		"side_sign": side_sign,
		"board_center": Vector3(board_x, 2.38, -12.75),
		"target_center": Vector3(center_x + 0.65 * side_sign, 2.38, -11.35),
		"teacher_pos": Vector3(teacher_x, 0.0, -10.55),
		"student_stand": Vector3(center_x - 1.45 * side_sign, 0.05, -7.25),
		"student_stand_portrait": Vector3(center_x + 0.65 * side_sign - 0.56, 0.05, -7.65),
	}


func apply_quality_visuals(quality: int) -> void:
	_current_quality = quality
	var show_fx := quality >= 1 # Medium or High

	for node in _quality_fx_nodes:
		if is_instance_valid(node):
			node.visible = show_fx

	if is_instance_valid(_yard_grass_mmi) and _yard_grass_mmi.multimesh:
		_yard_grass_mmi.visible = show_fx
		if quality >= 2:
			_yard_grass_mmi.multimesh.visible_instance_count = _yard_grass_total
		elif quality == 1:
			_yard_grass_mmi.multimesh.visible_instance_count = int(_yard_grass_total * 0.55)

	if is_instance_valid(_yard_flowers_mmi) and _yard_flowers_mmi.multimesh:
		_yard_flowers_mmi.visible = show_fx
		if quality >= 2:
			_yard_flowers_mmi.multimesh.visible_instance_count = _yard_flowers_total
		elif quality == 1:
			_yard_flowers_mmi.multimesh.visible_instance_count = int(_yard_flowers_total * 0.55)

	if world_env and world_env.environment:
		var env := world_env.environment
		match quality:
			0: # LOW
				env.glow_enabled = false
				_glow_active = false
				env.fog_density = 0.0016
				env.fog_sun_scatter = 0.08
				env.adjustment_enabled = true
				env.adjustment_brightness = 0.99
				env.adjustment_contrast = 1.06
				env.adjustment_saturation = 1.10
			1: # MEDIUM — light tasteful bloom, never washes out whiteboards/text
				env.glow_enabled = true
				_glow_active = true
				env.glow_intensity = 0.34
				env.glow_strength = 0.70
				env.glow_bloom = 0.07
				env.glow_hdr_threshold = 1.24
				env.glow_hdr_scale = 1.8
				env.glow_blend_mode = Environment.GLOW_BLEND_MODE_SOFTLIGHT
				env.fog_density = 0.0024
				env.fog_sun_scatter = 0.24
				env.adjustment_enabled = true
				env.adjustment_brightness = 1.00
				env.adjustment_contrast = 1.10
				env.adjustment_saturation = 1.16
			_: # HIGH — richer warm HDR bloom
				env.glow_enabled = true
				_glow_active = true
				env.glow_intensity = 0.50
				env.glow_strength = 0.88
				env.glow_bloom = 0.12
				env.glow_hdr_threshold = 1.18
				env.glow_hdr_scale = 2.0
				env.glow_blend_mode = Environment.GLOW_BLEND_MODE_SOFTLIGHT
				env.fog_density = 0.0028
				env.fog_sun_scatter = 0.30
				env.adjustment_enabled = true
				env.adjustment_brightness = 1.01
				env.adjustment_contrast = 1.12
				env.adjustment_saturation = 1.18


func update_zone_visibility(player_x: float) -> void:
	# Keep both zones visible across the yard-door threshold band [8.0, 16.0] so nothing pops.
	var show_school := player_x <= ZONE_HIDE_SCHOOL_X
	var show_yard := player_x >= ZONE_HIDE_YARD_X
	if show_school != school_interior_visible:
		school_interior_visible = show_school
		if _school_interior_root:
			_school_interior_root.visible = show_school
	if show_yard != yard_detail_visible:
		yard_detail_visible = show_yard
		if _yard_detail_root:
			_yard_detail_root.visible = show_yard


func update_world(delta: float) -> void:
	for i in range(_clouds.size()):
		var c := _clouds[i]
		c.position.x += (0.50 + float(i % 3) * 0.20) * delta
		if c.position.x > 72.0:
			c.position.x = -24.0


func apply_subjects(subjects: Array) -> void:
	var fallbacks := ["فصل ١", "فصل ٢"]
	for i in range(2):
		var s_id := ""
		var s_name: String = fallbacks[i]
		if i < subjects.size() and typeof(subjects[i]) == TYPE_DICTIONARY:
			var d: Dictionary = subjects[i]
			s_id = str(d.get("id", ""))
			var candidate := str(d.get("name", "")).strip_edges()
			if candidate != "":
				s_name = candidate
		if i < _door_sign_labels.size():
			_door_sign_labels[i].text = s_name
		if i < _board_title_labels.size():
			_board_title_labels[i].text = s_name
		if i < _board_line_labels.size():
			_set_board_lines(i, s_name)
		if i < teachers.size():
			teachers[i].set_subject(s_id, s_name)
	_build_subject_portals(subjects)


## Point one physical classroom at a specific subject (used by the corridor
## subject portals): door sign, board title/lines and the teacher all switch
## to that subject, so its questions are asked here and only its questions.
func set_classroom_subject(idx: int, s_id: String, s_name: String) -> void:
	if idx < _door_sign_labels.size():
		_door_sign_labels[idx].text = s_name
	if idx < _board_title_labels.size():
		_board_title_labels[idx].text = s_name
	_set_board_lines(idx, s_name)
	if idx < teachers.size():
		teachers[idx].set_subject(s_id, s_name)


func _set_board_lines(idx: int, s_name: String) -> void:
	if idx < 0 or idx >= _board_line_labels.size():
		return
	var lines: Array = _board_line_labels[idx]
	if lines.size() >= 2:
		(lines[0] as Label3D).text = "أهلًا بكم في فصل %s" % s_name
		(lines[1] as Label3D).text = "قرّب من الأستاذ واضغط E لبدء أسئلة المادة"


const PORTAL_FALLBACK_COLORS := [
	Color(0.08, 0.48, 0.42), Color(0.84, 0.38, 0.24), Color(0.15, 0.34, 0.85),
	Color(0.62, 0.30, 0.85), Color(0.85, 0.55, 0.10), Color(0.10, 0.55, 0.70),
	Color(0.75, 0.25, 0.45), Color(0.30, 0.55, 0.20), Color(0.45, 0.35, 0.85),
	Color(0.85, 0.35, 0.55), Color(0.20, 0.60, 0.55), Color(0.55, 0.45, 0.15),
]

## Freestanding subject portal doors along the corridor south side: one per
## subject the student actually has (from the session payload), each with a
## big readable sign and a real hinged leaf that swings open as the player
## approaches. Stepping through (or pressing E, handled in main.gd) takes
## the player into the physical classroom, re-pointed at that subject.
func _build_subject_portals(subjects: Array) -> void:
	for r in _portal_roots:
		if is_instance_valid(r):
			r.queue_free()
	_portal_roots.clear()
	_portal_door_states.clear()
	subject_portals.clear()
	if _portal_wall_root != null and is_instance_valid(_portal_wall_root):
		_portal_wall_root.queue_free()
	_portal_wall_root = Node3D.new()
	_portal_wall_root.name = "PortalWall"
	_school_interior_root.add_child(_portal_wall_root)

	var usable: Array[Dictionary] = []
	for s in subjects:
		if typeof(s) == TYPE_DICTIONARY:
			var d: Dictionary = s
			if str(d.get("name", "")).strip_edges() != "":
				usable.append(d)
	var n := mini(usable.size(), 14)
	if n == 0:
		return
	var spacing := minf(2.5, 20.0 / float(maxi(n, 1)))
	var start_x := -float(n - 1) * spacing * 0.5
	var gold := _mat(Color(0.95, 0.76, 0.18), 0.30)
	gold.metallic = 0.40
	var frame_mat := _mat(Color(0.36, 0.24, 0.14), 0.60)

	for i in range(n):
		var d: Dictionary = usable[i]
		var s_name := str(d.get("name", "")).strip_edges()
		var s_id := str(d.get("id", ""))
		var col: Color = PORTAL_FALLBACK_COLORS[i % PORTAL_FALLBACK_COLORS.size()]
		var hex := str(d.get("color", "")).strip_edges()
		if hex != "" and Color.html_is_valid(hex.trim_prefix("#")):
			col = Color.html(hex)
		var x := start_x + float(i) * spacing
		var root := Node3D.new()
		root.position = Vector3(x, 0.0, 3.42)
		_school_interior_root.add_child(root)
		_portal_roots.append(root)

		# Hinged leaf on a left-side pivot: swings inward (away from the
		# player) when approached — a real door, not a solid slab.
		var pivot := Node3D.new()
		pivot.position = Vector3(-0.80, 0.0, 0.0)
		root.add_child(pivot)
		var leaf := Node3D.new()
		pivot.add_child(leaf)
		var panel := _box(Vector3(1.55, 2.30, 0.10), _mat(col, 0.50))
		panel.position = Vector3(0.80, 1.17, 0.0)
		panel.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		leaf.add_child(panel)
		var handle := _box(Vector3(0.16, 0.05, 0.06), gold)
		handle.position = Vector3(1.42, 1.08, -0.09)
		handle.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		leaf.add_child(handle)
		var leaf_body := AnimatableBody3D.new()
		leaf_body.sync_to_physics = false
		var leaf_cs := CollisionShape3D.new()
		var leaf_bs := BoxShape3D.new()
		leaf_bs.size = Vector3(1.55, 2.30, 0.12)
		leaf_cs.shape = leaf_bs
		leaf_cs.position = Vector3(0.80, 1.17, 0.0)
		leaf_body.add_child(leaf_cs)
		leaf.add_child(leaf_body)
		_portal_door_states.append({"pivot": pivot, "angle": 0.0, "target": 0.0})
		for px in [-0.92, 0.92]:
			var post := _box(Vector3(0.18, 2.62, 0.16), frame_mat)
			post.position = Vector3(px, 1.31, 0.0)
			post.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			root.add_child(post)
		var lintel := _box(Vector3(2.02, 0.20, 0.16), frame_mat)
		lintel.position = Vector3(0.0, 2.68, 0.0)
		lintel.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		root.add_child(lintel)
		var trim := _box(Vector3(2.02, 0.07, 0.18), gold)
		trim.position = Vector3(0.0, 2.52, 0.0)
		trim.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		root.add_child(trim)

		var sign_bg := _box(Vector3(2.06, 0.58, 0.08), _mat(col.darkened(0.25), 0.45))
		sign_bg.position = Vector3(0.0, 3.14, -0.15)
		sign_bg.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		root.add_child(sign_bg)
		# Sign faces the corridor only (player side, -Z): Label3D's front is
		# +Z by default, so rotate PI. No back twin — labels are single-sided
		# now, so from inside the wing you see the sign's plain back board,
		# never mirrored text.
		var sign := _make_label3d(s_name, _bold_font, 54, Color(1.0, 0.99, 0.95))
		sign.pixel_size = 0.0062
		sign.width = 2.0 / sign.pixel_size
		sign.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		sign.rotation.y = PI
		sign.position = Vector3(0.0, 3.14, -0.21)
		root.add_child(sign)

		# «ادخل الفصل» rides on the leaf itself (front face toward the
		# player) so it swings away with the door as it opens.
		var hint := _make_label3d("ادخل الفصل", _bold_font, 44, Color(1.0, 0.99, 0.95))
		hint.pixel_size = 0.0056
		hint.rotation.y = PI
		hint.position = Vector3(0.80, 0.62, -0.09)
		leaf.add_child(hint)

		subject_portals.append({
			"pos": Vector3(x, 0.0, 3.42),
			"id": s_id,
			"name": s_name,
			"color": col,
		})

	var door_xs: Array = subject_portals.map(func(p: Dictionary) -> float: return (p["pos"] as Vector3).x)
	_build_portal_wall(door_xs)


## The wall the portal doors actually sit in (z = 3.42): styled wall
## segments between the door openings + a transom above each opening, built
## with the same plaster/wainscot/trim language as the north classroom
## wall — so the doors read as classrooms built into a wall, not boards
## standing in the corridor. Behind it lies the south classrooms wing.
func _build_portal_wall(door_xs: Array) -> void:
	if _portal_wall_root == null:
		return
	if _portal_wall_mats.is_empty():
		var trim_teal := _mat(Color(0.06, 0.40, 0.35), 0.44)
		trim_teal.metallic = 0.08
		var trim_gold := _mat(Color(0.92, 0.72, 0.18), 0.30)
		trim_gold.metallic = 0.42
		_portal_wall_mats = {
			"upper": _make_plaster_mat(Color(0.88, 0.82, 0.73), 0.86, 0.20),
			"lower": _make_plaster_mat(Color(0.67, 0.55, 0.43), 0.78, 0.24),
			"trim": trim_teal,
			"gold": trim_gold,
			"base": _wood_dark_mat,
		}
	var upper: Material = _portal_wall_mats["upper"]

	# Merge the door openings (they can overlap when many subjects shrink
	# the spacing), then fill every gap with a wall segment.
	var openings: Array = []
	for dx in door_xs:
		openings.append([dx - 0.98, dx + 0.98])
	openings.sort_custom(func(a: Array, b: Array) -> bool: return a[0] < b[0])
	var cursor := -12.0
	for op in openings:
		var o0: float = op[0]
		var o1: float = op[1]
		if o0 > cursor + 0.05:
			_portal_wall_segment(cursor, o0)
		cursor = maxf(cursor, o1)
		# Transom above this doorway (y = 2.52 .. 3.95), like the north doors
		var transom := _box(Vector3(1.96, 1.43, 0.24), upper)
		transom.position = Vector3((o0 + o1) * 0.5, 3.235, 3.42)
		transom.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_portal_wall_root.add_child(transom)
	if cursor < 12.0 - 0.05:
		_portal_wall_segment(cursor, 12.0)


func _portal_wall_segment(x0: float, x1: float) -> void:
	var len := x1 - x0
	if len <= 0.05:
		return
	var cx := (x0 + x1) * 0.5
	var upper: Material = _portal_wall_mats["upper"]
	var lower: Material = _portal_wall_mats["lower"]
	var trim: Material = _portal_wall_mats["trim"]
	var gold: Material = _portal_wall_mats["gold"]
	var base: Material = _portal_wall_mats["base"]

	var low_mesh := _box(Vector3(len, 1.15, 0.24), lower)
	low_mesh.position = Vector3(cx, 0.575, 3.42)
	_portal_wall_root.add_child(low_mesh)
	var up_mesh := _box(Vector3(len, 2.80, 0.24), upper)
	up_mesh.position = Vector3(cx, 1.15 + 1.40, 3.42)
	_portal_wall_root.add_child(up_mesh)
	var rail := _box(Vector3(len + 0.02, 0.10, 0.29), trim)
	rail.position = Vector3(cx, 1.15, 3.42)
	rail.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_portal_wall_root.add_child(rail)
	var accent := _box(Vector3(len + 0.015, 0.035, 0.30), gold)
	accent.position = Vector3(cx, 1.215, 3.42)
	accent.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_portal_wall_root.add_child(accent)
	var base_mesh := _box(Vector3(len + 0.02, 0.14, 0.28), base)
	base_mesh.position = Vector3(cx, 0.07, 3.42)
	base_mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_portal_wall_root.add_child(base_mesh)

	var sb := StaticBody3D.new()
	var cs := CollisionShape3D.new()
	var bs := BoxShape3D.new()
	bs.size = Vector3(len, 3.95, 0.24)
	cs.shape = bs
	sb.position = Vector3(cx, 1.975, 3.42)
	sb.add_child(cs)
	_portal_wall_root.add_child(sb)


## Swing portal leaves open while the player is near one, closed otherwise.
## Negative angle swings the leaf inward (+Z, away from the corridor player),
## the same convention as SchoolDoor.
func update_portal_doors(player_pos: Vector3, delta: float) -> void:
	for i in range(mini(_portal_door_states.size(), subject_portals.size())):
		var st: Dictionary = _portal_door_states[i]
		var pivot: Node3D = st.get("pivot")
		if pivot == null or not is_instance_valid(pivot):
			continue
		var pp: Vector3 = subject_portals[i]["pos"]
		var dist := Vector2(pp.x - player_pos.x, pp.z - player_pos.z).length()
		st["target"] = -1.85 if dist < 3.1 else 0.0
		st["angle"] = lerpf(float(st["angle"]), float(st["target"]), minf(1.0, delta * 5.8))
		pivot.rotation.y = float(st["angle"])


func get_open_portal_count() -> int:
	var c := 0
	for st in _portal_door_states:
		if float(st.get("angle", 0.0)) < -1.2:
			c += 1
	return c


func _init_shared_procedural_textures() -> void:
	_contact_shadow_mat = _make_contact_shadow_mat()
	_ao_strip_mat = _make_ao_strip_mat()
	_wall_normal_tex = _make_plaster_normal_texture()
	_wood_normal_tex = _make_wood_normal_texture()
	_stone_normal_tex = _make_stone_normal_texture()
	_locker_tex = _make_brushed_metal_texture()

	var desk_wood_tex := _make_wood_texture(Color(0.80, 0.61, 0.39), Color(0.71, 0.52, 0.32))
	_wood_prop_mat = StandardMaterial3D.new()
	_wood_prop_mat.albedo_texture = desk_wood_tex
	_wood_prop_mat.normal_enabled = true
	_wood_prop_mat.normal_texture = _wood_normal_tex
	_wood_prop_mat.normal_scale = 0.25
	_wood_prop_mat.roughness = 0.48
	_wood_prop_mat.metallic_specular = 0.48
	_wood_prop_mat.uv1_scale = Vector3(1.5, 1.5, 1.0)

	var dark_wood_tex := _make_wood_texture(Color(0.50, 0.33, 0.19), Color(0.43, 0.27, 0.15))
	_wood_dark_mat = StandardMaterial3D.new()
	_wood_dark_mat.albedo_texture = dark_wood_tex
	_wood_dark_mat.normal_enabled = true
	_wood_dark_mat.normal_texture = _wood_normal_tex
	_wood_dark_mat.normal_scale = 0.30
	_wood_dark_mat.roughness = 0.56
	_wood_dark_mat.uv1_scale = Vector3(2.0, 2.0, 1.0)


func _setup_lighting_and_sky() -> void:
	var sky_mat := ProceduralSkyMaterial.new()
	sky_mat.sky_top_color = Color(0.16, 0.50, 0.92)
	sky_mat.sky_horizon_color = Color(0.85, 0.93, 0.99)
	sky_mat.sky_curve = 0.14
	sky_mat.sky_energy_multiplier = 1.12
	sky_mat.ground_bottom_color = Color(0.62, 0.56, 0.48)
	sky_mat.ground_horizon_color = Color(0.86, 0.82, 0.75)
	sky_mat.sun_angle_max = 22.0
	sky_mat.sun_curve = 0.06

	var sky := Sky.new()
	sky.sky_material = sky_mat

	var env := Environment.new()
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	# Natural warm/cool hemisphere balance: sky light + warm bounce tint (keeps ceilings warm cream!)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_sky_contribution = 0.38
	env.ambient_light_color = Color(0.96, 0.91, 0.82)
	env.ambient_light_energy = 0.38
	# HDR ACES tonemapping with balanced exposure (rich outdoor contrast, crisp whiteboards)
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.tonemap_exposure = 0.88
	env.tonemap_white = 4.2
	# Soft atmospheric depth outdoors
	env.fog_enabled = true
	env.fog_light_color = Color(0.86, 0.92, 0.98)
	env.fog_light_energy = 1.04
	env.fog_sun_scatter = 0.24
	env.fog_density = 0.0024
	env.fog_sky_affect = 0.14
	# Subtle HDR-feel grading
	env.adjustment_enabled = true
	env.adjustment_brightness = 1.00
	env.adjustment_contrast = 1.10
	env.adjustment_saturation = 1.16

	world_env = WorldEnvironment.new()
	world_env.environment = env
	add_child(world_env)

	# Warm golden sun with tuned soft shadows (no acne or peter-panning)
	sun_light = DirectionalLight3D.new()
	sun_light.light_color = Color(1.0, 0.93, 0.79)
	sun_light.light_energy = 1.08
	sun_light.rotation_degrees = Vector3(-37.0, 22.0, 0.0)
	sun_light.shadow_enabled = true
	sun_light.shadow_bias = 0.022
	sun_light.shadow_normal_bias = 1.55
	sun_light.shadow_opacity = 0.62
	sun_light.shadow_blur = 1.45
	sun_light.directional_shadow_max_distance = 44.0
	add_child(sun_light)

	# Warm ceiling bounce fill lights inside school (subtle so window sun & contact shadows stay crisp)
	var fill_positions := [
		Vector3(0.0, 3.45, 0.8),
		Vector3(-6.0, 3.45, -8.2),
		Vector3(6.0, 3.45, -8.2),
		Vector3(0.0, 3.45, 7.0),
	]
	for pos in fill_positions:
		var omni := OmniLight3D.new()
		omni.position = pos
		omni.light_color = Color(1.0, 0.94, 0.84)
		omni.light_energy = 0.36
		omni.omni_range = 15.0
		omni.omni_attenuation = 1.32
		omni.shadow_enabled = false
		_school_interior_root.add_child(omni)


func _build_exterior_lawn_and_sky_props() -> void:
	# Richer textured surrounding grass meadow beneath the school & beyond the yard fence
	var grass_tex := _make_meadow_texture()
	var grass_mat := StandardMaterial3D.new()
	grass_mat.albedo_texture = grass_tex
	grass_mat.uv1_scale = Vector3(26.0, 22.0, 1.0)
	grass_mat.roughness = 0.90
	var lawn := _box(Vector3(140.0, 0.24, 110.0), grass_mat)
	lawn.position = Vector3(22.0, -0.26, 0.0)
	lawn.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(lawn)

	# Richer multi-cluster trees batched into MultiMeshInstance3D per zone (saves ~45 draw calls!)
	var trunk_mat := _make_bark_mat()
	var leaf_a := _make_foliage_mat(Color(0.16, 0.56, 0.30))
	var leaf_b := _make_foliage_mat(Color(0.27, 0.68, 0.34))

	var always_trees := [
		{ "pos": Vector3(-9.5, 0.0, 15.2), "s": 1.00 },
		{ "pos": Vector3(-2.5, 0.0, 16.2), "s": 1.14 },
		{ "pos": Vector3(4.5, 0.0, 15.6), "s": 1.06 },
		{ "pos": Vector3(10.0, 0.0, 16.4), "s": 1.02 },
	]
	var school_side_trees := [
		{ "pos": Vector3(-15.5, 0.0, -6.2), "s": 1.08 },
		{ "pos": Vector3(-15.2, 0.0, -10.5), "s": 1.18 },
	]
	var far_yard_trees := [
		{ "pos": Vector3(24.0, 0.0, -22.0), "s": 1.12 },
		{ "pos": Vector3(38.0, 0.0, -22.5), "s": 1.04 },
		{ "pos": Vector3(56.5, 0.0, -10.0), "s": 1.15 },
		{ "pos": Vector3(57.2, 0.0, 1.5), "s": 1.08 },
		{ "pos": Vector3(56.5, 0.0, 12.5), "s": 1.14 },
		{ "pos": Vector3(24.0, 0.0, 23.0), "s": 1.06 },
		{ "pos": Vector3(40.0, 0.0, 23.2), "s": 1.18 },
	]
	_build_tree_batch(always_trees, trunk_mat, leaf_a, leaf_b, false, self)
	_build_tree_batch(school_side_trees, trunk_mat, leaf_a, leaf_b, false, _school_interior_root)
	_build_tree_batch(far_yard_trees, trunk_mat, leaf_a, leaf_b, false, _yard_detail_root)

	# Bright visible stylized sun disc + additive soft halo billboard (fake bloom + HDR glow source)
	var sun_pos := Vector3(54.0, 34.0, 36.0)
	var sun_mat := StandardMaterial3D.new()
	sun_mat.albedo_color = Color(1.0, 0.96, 0.70)
	sun_mat.emission_enabled = true
	sun_mat.emission = Color(1.0, 0.92, 0.52)
	sun_mat.emission_energy_multiplier = 2.4
	sun_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	var sun_orb := _sphere(2.6, sun_mat)
	sun_orb.position = sun_pos
	sun_orb.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(sun_orb)

	var sun_halo := _make_additive_halo_billboard(16.0, Color(1.0, 0.88, 0.48, 0.52))
	sun_halo.position = sun_pos
	add_child(sun_halo)
	_quality_fx_nodes.append(sun_halo)

	# Softer drifting fluffy clouds (warm lit top + subtle cool underside)
	var cloud_mat := StandardMaterial3D.new()
	cloud_mat.albedo_color = Color(1.0, 0.99, 0.97)
	cloud_mat.roughness = 0.96
	cloud_mat.emission_enabled = true
	cloud_mat.emission = Color(0.95, 0.96, 1.0)
	cloud_mat.emission_energy_multiplier = 0.36
	cloud_mat.rim_enabled = true
	cloud_mat.rim = 0.30
	cloud_mat.rim_tint = 0.25
	var cloud_spots := [
		Vector3(20.0, 12.6, -18.0),
		Vector3(38.0, 13.8, -12.0),
		Vector3(54.0, 11.8, -3.5),
		Vector3(30.0, 14.5, 13.0),
		Vector3(48.0, 12.8, 17.5),
		Vector3(8.0, 13.5, 16.0),
	]
	for ci in range(cloud_spots.size()):
		var cloud := Node3D.new()
		cloud.position = cloud_spots[ci]
		var sc := 0.88 + float(ci % 3) * 0.22
		cloud.scale = Vector3(sc, sc * 0.68, sc)
		add_child(cloud)
		var puff_mm := MultiMesh.new()
		puff_mm.transform_format = MultiMesh.TRANSFORM_3D
		var puff_sph := SphereMesh.new()
		puff_sph.radius = 1.0
		puff_sph.height = 2.0
		puff_sph.radial_segments = 14
		puff_sph.rings = 10
		puff_mm.mesh = puff_sph
		var puffs := [
			[Vector3(0.0, 0.0, 0.0), Vector3(1.95, 1.65, 1.75)],
			[Vector3(-1.75, -0.22, 0.20), Vector3(1.48, 1.25, 1.40)],
			[Vector3(1.85, -0.18, -0.15), Vector3(1.56, 1.30, 1.45)],
			[Vector3(0.35, 0.46, 0.30), Vector3(1.38, 1.22, 1.32)],
			[Vector3(-0.75, 0.34, -0.22), Vector3(1.22, 1.08, 1.18)],
		]
		puff_mm.instance_count = puffs.size()
		for pi in range(puffs.size()):
			var b := Basis.IDENTITY.scaled(puffs[pi][1])
			puff_mm.set_instance_transform(pi, Transform3D(b, puffs[pi][0]))
		var puff_mmi := MultiMeshInstance3D.new()
		puff_mmi.multimesh = puff_mm
		puff_mmi.material_override = cloud_mat
		puff_mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		cloud.add_child(puff_mmi)
		_clouds.append(cloud)


func _build_floors_and_ceilings() -> void:
	# Corridor floor with speckled warm terrazzo tiles + subtle polished sheen
	var tile_tex := _make_terrazzo_texture(Color(0.84, 0.78, 0.68), Color(0.77, 0.70, 0.60), Color(0.55, 0.48, 0.40))
	var corr_floor_mat := StandardMaterial3D.new()
	corr_floor_mat.albedo_texture = tile_tex
	corr_floor_mat.normal_enabled = true
	corr_floor_mat.normal_texture = _stone_normal_tex
	corr_floor_mat.normal_scale = 0.22
	corr_floor_mat.uv1_scale = Vector3(12.0, 4.5, 1.0)
	corr_floor_mat.roughness = 0.40
	corr_floor_mat.metallic_specular = 0.56

	_add_solid_box(Vector3(0.0, -0.1, 0.85), Vector3(24.0, 0.2, 8.7), corr_floor_mat, self, false)

	# Classroom floors with grained warm honey wood planks + normal seams
	var wood_tex := _make_wood_texture(Color(0.80, 0.62, 0.40), Color(0.71, 0.53, 0.33))
	var wood_floor_mat := StandardMaterial3D.new()
	wood_floor_mat.albedo_texture = wood_tex
	wood_floor_mat.normal_enabled = true
	wood_floor_mat.normal_texture = _wood_normal_tex
	wood_floor_mat.normal_scale = 0.28
	wood_floor_mat.uv1_scale = Vector3(6.0, 5.0, 1.0)
	wood_floor_mat.roughness = 0.46
	wood_floor_mat.metallic_specular = 0.50

	_add_solid_box(Vector3(0.0, -0.1, -8.25), Vector3(24.0, 0.2, 9.5), wood_floor_mat, self, false)

	# South classrooms wing floor (same honey wood as the north classrooms):
	# the subject portal doors open onto this real enclosed wing.
	_add_solid_box(Vector3(0.0, -0.1, 6.91), Vector3(24.0, 0.2, 6.98), wood_floor_mat, self, false)

	# Subtle floor-edge ambient occlusion strips along corridor & classroom walls
	_add_ao_strip(Vector3(0.0, 0.014, -3.12), Vector2(23.6, 0.52), 0.0, _school_interior_root)
	_add_ao_strip(Vector3(0.0, 0.014, 3.08), Vector2(23.6, 0.52), 0.0, _school_interior_root)
	_add_ao_strip(Vector3(0.0, 0.014, 3.76), Vector2(23.6, 0.52), PI, _school_interior_root)
	_add_ao_strip(Vector3(0.0, 0.014, 10.02), Vector2(23.6, 0.52), PI, _school_interior_root)
	_add_ao_strip(Vector3(-11.62, 0.014, 6.9), Vector2(6.9, 0.52), PI * 0.5, _school_interior_root)
	_add_ao_strip(Vector3(11.62, 0.014, 6.9), Vector2(6.9, 0.52), -PI * 0.5, _school_interior_root)
	_add_ao_strip(Vector3(0.0, 0.014, -12.62), Vector2(23.6, 0.52), 0.0, _school_interior_root)
	_add_ao_strip(Vector3(-11.62, 0.014, -3.9), Vector2(17.8, 0.52), PI * 0.5, _school_interior_root)
	_add_ao_strip(Vector3(11.62, 0.014, -8.25), Vector2(9.2, 0.52), -PI * 0.5, _school_interior_root)

	# Ceiling (warm cream plaster) — spans the north classrooms, the corridor
	# and the south classrooms wing (z: -13.1 .. 10.4)
	var ceil_mat := _make_plaster_mat(Color(0.93, 0.90, 0.84), 0.88, 0.14)
	_add_solid_box(Vector3(0.0, 4.05, -1.35), Vector3(24.4, 0.2, 23.5), ceil_mat)

	# School exterior terracotta roof overhang visible from the outdoor games yard
	var roof_trim := _mat(Color(0.76, 0.35, 0.22), 0.68)
	var roof_cap := _box(Vector3(25.2, 0.36, 24.3), roof_trim)
	roof_cap.position = Vector3(0.0, 4.32, -1.35)
	add_child(roof_cap)

	# Wooden ceiling beams batched into 1 MultiMeshInstance3D (occluded by solid roof above, so shadow caster OFF)
	var beam_transforms: Array[Transform3D] = []
	for bx in [-9.0, -5.0, -1.6, 1.6, 5.0, 9.0]:
		beam_transforms.append(Transform3D(Basis.IDENTITY.scaled(Vector3(0.26, 0.22, 23.3)), Vector3(bx, 3.84, -1.35)))
	for bz in [-1.8, 0.85, 3.4, 6.4, 9.2]:
		beam_transforms.append(Transform3D(Basis.IDENTITY.scaled(Vector3(23.8, 0.18, 0.24)), Vector3(0.0, 3.86, bz)))
	var beams_mm := MultiMesh.new()
	beams_mm.transform_format = MultiMesh.TRANSFORM_3D
	var unit_box := BoxMesh.new()
	unit_box.size = Vector3.ONE
	beams_mm.mesh = unit_box
	beams_mm.instance_count = beam_transforms.size()
	for bi in range(beam_transforms.size()):
		beams_mm.set_instance_transform(bi, beam_transforms[bi])
	var beams_mmi := MultiMeshInstance3D.new()
	beams_mmi.multimesh = beams_mm
	beams_mmi.material_override = _wood_dark_mat
	beams_mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_school_interior_root.add_child(beams_mmi)

	# Emissive ceiling light panels batched into 2 MultiMeshInstance3Ds + 1 additive halo MultiMesh (huge draw-call savings!)
	var light_panel_mat := _mat(Color(1.0, 0.98, 0.88), 0.18)
	light_panel_mat.emission_enabled = true
	light_panel_mat.emission = Color(1.0, 0.95, 0.80)
	light_panel_mat.emission_energy_multiplier = 1.65
	var frame_mat := _mat(Color(0.30, 0.36, 0.37), 0.42)
	frame_mat.metallic = 0.25

	var light_positions := [
		Vector3(-7.0, 3.88, -0.4),
		Vector3(-3.3, 3.88, -0.4),
		Vector3(0.0, 3.88, -0.4),
		Vector3(3.3, 3.88, -0.4),
		Vector3(7.0, 3.88, -0.4),
		Vector3(-3.3, 3.88, 2.2),
		Vector3(3.3, 3.88, 2.2),
		Vector3(-6.0, 3.88, -6.2),
		Vector3(-6.0, 3.88, -9.2),
		Vector3(6.0, 3.88, -6.2),
		Vector3(6.0, 3.88, -9.2),
		Vector3(-6.0, 3.88, 5.8),
		Vector3(0.0, 3.88, 5.8),
		Vector3(6.0, 3.88, 5.8),
		Vector3(-6.0, 3.88, 8.8),
		Vector3(0.0, 3.88, 8.8),
		Vector3(6.0, 3.88, 8.8),
	]

	var frames_mm := MultiMesh.new()
	frames_mm.transform_format = MultiMesh.TRANSFORM_3D
	var fb := BoxMesh.new()
	fb.size = Vector3(1.52, 0.08, 0.68)
	frames_mm.mesh = fb
	frames_mm.instance_count = light_positions.size()

	var panels_mm := MultiMesh.new()
	panels_mm.transform_format = MultiMesh.TRANSFORM_3D
	var pb := BoxMesh.new()
	pb.size = Vector3(1.36, 0.05, 0.52)
	panels_mm.mesh = pb
	panels_mm.instance_count = light_positions.size()

	var halos_mm := MultiMesh.new()
	halos_mm.transform_format = MultiMesh.TRANSFORM_3D
	var hp := PlaneMesh.new()
	hp.size = Vector2(2.35, 1.35)
	halos_mm.mesh = hp
	halos_mm.instance_count = light_positions.size()

	for li in range(light_positions.size()):
		var lp: Vector3 = light_positions[li]
		frames_mm.set_instance_transform(li, Transform3D(Basis.IDENTITY, lp))
		panels_mm.set_instance_transform(li, Transform3D(Basis.IDENTITY, lp + Vector3(0.0, -0.03, 0.0)))
		# Flip plane downward (+Y -> -Y) so it faces down into the room
		var halo_basis := Basis(Vector3.RIGHT, PI)
		halos_mm.set_instance_transform(li, Transform3D(halo_basis, lp + Vector3(0.0, -0.08, 0.0)))

	var frames_mmi := MultiMeshInstance3D.new()
	frames_mmi.multimesh = frames_mm
	frames_mmi.material_override = frame_mat
	frames_mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_school_interior_root.add_child(frames_mmi)

	var panels_mmi := MultiMeshInstance3D.new()
	panels_mmi.multimesh = panels_mm
	panels_mmi.material_override = light_panel_mat
	panels_mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_school_interior_root.add_child(panels_mmi)

	var halos_mmi := MultiMeshInstance3D.new()
	halos_mmi.multimesh = halos_mm
	halos_mmi.material_override = _make_additive_halo_mat(Color(1.0, 0.94, 0.74, 0.24))
	halos_mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_school_interior_root.add_child(halos_mmi)
	_quality_fx_nodes.append(halos_mmi)


func _build_walls_and_windows() -> void:
	var wall_top := _make_plaster_mat(Color(0.88, 0.82, 0.73), 0.86, 0.20)
	var wainscot := _make_plaster_mat(Color(0.67, 0.55, 0.43), 0.78, 0.24)
	var trim_teal := _mat(Color(0.06, 0.40, 0.35), 0.44)
	trim_teal.metallic = 0.08
	var trim_gold := _mat(Color(0.92, 0.72, 0.18), 0.30)
	trim_gold.metallic = 0.42
	var baseboard := _wood_dark_mat

	# North corridor wall (z = -3.5) with doorway openings at x = -5.0 and x = +5.0 (each 1.72m wide)
	_build_styled_wall(Vector3(-8.93, 0.0, -3.5), Vector3(6.14, 3.95, 0.24), wall_top, wainscot, trim_teal, trim_gold, baseboard, _school_interior_root)
	_build_styled_wall(Vector3(0.0, 0.0, -3.5), Vector3(8.28, 3.95, 0.24), wall_top, wainscot, trim_teal, trim_gold, baseboard, _school_interior_root)
	_build_styled_wall(Vector3(8.93, 0.0, -3.5), Vector3(6.14, 3.95, 0.24), wall_top, wainscot, trim_teal, trim_gold, baseboard, _school_interior_root)

	# Transoms above each classroom doorway (y = 2.52 .. 3.95)
	for dx in [-5.0, 5.0]:
		_add_solid_box(Vector3(dx, 3.235, -3.5), Vector3(1.74, 1.43, 0.24), wall_top, _school_interior_root)

	# Far north wall of both classrooms (z = -13.0)
	_build_styled_wall(Vector3(0.0, 0.0, -13.0), Vector3(24.0, 3.95, 0.24), wall_top, wainscot, trim_teal, trim_gold, baseboard)

	# Center dividing wall between Classroom 1 and Classroom 2 (x = 0, z: -13.0..-3.5)
	_build_styled_wall(Vector3(0.0, 0.0, -8.25), Vector3(0.24, 3.95, 9.5), wall_top, wainscot, trim_teal, trim_gold, baseboard, _school_interior_root)

	# Corridor West wall (x = -12.0, z: -3.5..5.2)
	_build_styled_wall(Vector3(-12.0, 0.0, 0.85), Vector3(0.24, 3.95, 8.7), wall_top, wainscot, trim_teal, trim_gold, baseboard)

	# Corridor East wall (x = +12.0, z: -3.5..5.2) with wide EXIT DOOR opening to Games Yard at z = 0.85
	_build_styled_wall(Vector3(12.0, 0.0, -2.0), Vector3(0.26, 3.95, 3.0), wall_top, wainscot, trim_teal, trim_gold, baseboard)
	_build_styled_wall(Vector3(12.0, 0.0, 3.70), Vector3(0.26, 3.95, 3.0), wall_top, wainscot, trim_teal, trim_gold, baseboard)
	_add_solid_box(Vector3(12.0, 3.285, 0.85), Vector3(0.26, 1.33, 2.74), wall_top)

	# Classroom outer side walls with tall sunlit windows (x = -12.0 and x = +12.0, z: -13.0..-3.5)
	_build_window_wall_x(-12.0, -13.0, -3.5, wall_top, wainscot, trim_teal)
	_build_window_wall_x(12.0, -13.0, -3.5, wall_top, wainscot, trim_teal)

	# Side walls extended south to enclose the south classrooms wing (z: 5.2..10.4)
	_build_styled_wall(Vector3(-12.0, 0.0, 7.8), Vector3(0.24, 3.95, 5.2), wall_top, wainscot, trim_teal, trim_gold, baseboard, _school_interior_root)
	_build_styled_wall(Vector3(12.0, 0.0, 7.8), Vector3(0.26, 3.95, 5.2), wall_top, wainscot, trim_teal, trim_gold, baseboard, _school_interior_root)

	# South exterior wall of the classrooms wing (z = 10.4) with 4 panoramic
	# daylight windows — the wing's own outer wall, like the north classrooms.
	_build_window_wall_z(10.4, -12.0, 12.0, wall_top, wainscot, trim_teal)

	# Fake sunlit light shafts streaming inward through south corridor windows & classroom windows (Medium/High only)
	_build_sunlight_shafts()


func _build_sunlight_shafts() -> void:
	var shaft_mat := _make_light_shaft_mat(Color(1.0, 0.94, 0.74, 0.16))
	var shaft_root := Node3D.new()
	shaft_root.name = "SunlightShafts"
	_school_interior_root.add_child(shaft_root)
	_quality_fx_nodes.append(shaft_root)

	# 4 angled sunbeams streaming from the south wing windows (-Z inward and slightly -X matching sun yaw)
	var corr_windows := [-8.75, -3.45, 3.45, 8.75]
	var corr_widths := [3.6, 3.3, 3.3, 3.6]
	for i in range(corr_windows.size()):
		var beam := MeshInstance3D.new()
		var pm := PlaneMesh.new()
		pm.size = Vector2(corr_widths[i], 4.2)
		beam.mesh = pm
		beam.material_override = shaft_mat
		beam.position = Vector3(corr_windows[i] - 0.55, 1.55, 8.75)
		beam.rotation_degrees = Vector3(-52.0, -14.0, 0.0)
		beam.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		shaft_root.add_child(beam)

	# Soft window glow shafts inside Classroom 1 (west windows) and Classroom 2 (east windows)
	for wz in [-10.8, -5.7]:
		var beam_w := MeshInstance3D.new()
		var pm_w := PlaneMesh.new()
		pm_w.size = Vector2(2.3, 3.8)
		beam_w.mesh = pm_w
		beam_w.material_override = shaft_mat
		beam_w.position = Vector3(-10.55, 1.58, wz)
		beam_w.rotation_degrees = Vector3(-48.0, 90.0, 0.0)
		beam_w.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		shaft_root.add_child(beam_w)


func _build_styled_wall(
	pos_base: Vector3,
	size: Vector3,
	upper: Material,
	lower: Material,
	trim: Material,
	gold_trim: Material,
	baseboard: Material,
	visual_parent: Node3D = self
) -> void:
	var h := size.y
	var low_h := 1.15
	var up_h := h - low_h
	var sb := StaticBody3D.new()
	var cs := CollisionShape3D.new()
	var bs := BoxShape3D.new()
	bs.size = size
	cs.shape = bs
	sb.position = pos_base + Vector3(0.0, h * 0.5, 0.0)
	sb.add_child(cs)
	add_child(sb)

	var low_mesh := _box(Vector3(size.x, low_h, size.z), lower)
	low_mesh.position = pos_base + Vector3(0.0, low_h * 0.5, 0.0)
	visual_parent.add_child(low_mesh)

	var up_mesh := _box(Vector3(size.x, up_h, size.z), upper)
	up_mesh.position = pos_base + Vector3(0.0, low_h + up_h * 0.5, 0.0)
	visual_parent.add_child(up_mesh)

	var rail := _box(Vector3(size.x + 0.02, 0.10, size.z + 0.05), trim)
	rail.position = pos_base + Vector3(0.0, low_h, 0.0)
	rail.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	visual_parent.add_child(rail)

	var accent := _box(Vector3(size.x + 0.015, 0.035, size.z + 0.06), gold_trim)
	accent.position = pos_base + Vector3(0.0, low_h + 0.065, 0.0)
	accent.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	visual_parent.add_child(accent)

	var base := _box(Vector3(size.x + 0.02, 0.14, size.z + 0.04), baseboard)
	base.position = pos_base + Vector3(0.0, 0.07, 0.0)
	base.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	visual_parent.add_child(base)


func _build_window_wall_z(z_pos: float, x_min: float, x_max: float, upper: Material, lower: Material, trim: Material) -> void:
	var length := x_max - x_min
	var cx := (x_min + x_max) * 0.5
	_add_collider_only(Vector3(cx, 2.0, z_pos), Vector3(length, 4.0, 0.24))

	var low := _box(Vector3(length, 1.15, 0.24), lower)
	low.position = Vector3(cx, 0.575, z_pos)
	add_child(low)
	var sill := _box(Vector3(length, 0.11, 0.36), trim)
	sill.position = Vector3(cx, 1.18, z_pos)
	add_child(sill)
	var top := _box(Vector3(length, 0.65, 0.24), upper)
	top.position = Vector3(cx, 3.63, z_pos)
	add_child(top)

	var pillars := [
		[-11.5, 1.0],
		[-6.0, 0.9],
		[0.0, 2.8],
		[6.0, 0.9],
		[11.5, 1.0],
	]
	for p in pillars:
		var pil := _box(Vector3(p[1], 2.15, 0.26), upper)
		pil.position = Vector3(p[0], 2.28, z_pos)
		add_child(pil)

	var mullion_mat := _mat(Color(0.95, 0.94, 0.90), 0.42)
	var glass_mat := _glass_mat()
	var windows := [
		[-8.75, 4.5],
		[-3.45, 4.1],
		[3.45, 4.1],
		[8.75, 4.5],
	]
	for w in windows:
		var wx: float = w[0]
		var ww: float = w[1]
		var glass := _box(Vector3(ww, 2.08, 0.04), glass_mat)
		glass.position = Vector3(wx, 2.26, z_pos)
		glass.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(glass)
		var vm := _box(Vector3(0.08, 2.10, 0.12), mullion_mat)
		vm.position = Vector3(wx, 2.26, z_pos)
		add_child(vm)
		var hm := _box(Vector3(ww, 0.08, 0.12), mullion_mat)
		hm.position = Vector3(wx, 2.50, z_pos)
		add_child(hm)


func _build_window_wall_x(x_pos: float, z_min: float, z_max: float, upper: Material, lower: Material, trim: Material) -> void:
	var length := z_max - z_min
	var cz := (z_min + z_max) * 0.5
	_add_collider_only(Vector3(x_pos, 2.0, cz), Vector3(0.24, 4.0, length))

	var low := _box(Vector3(0.24, 1.15, length), lower)
	low.position = Vector3(x_pos, 0.575, cz)
	add_child(low)
	var sill := _box(Vector3(0.36, 0.11, length), trim)
	sill.position = Vector3(x_pos, 1.18, cz)
	add_child(sill)
	var top := _box(Vector3(0.24, 0.65, length), upper)
	top.position = Vector3(x_pos, 3.63, cz)
	add_child(top)

	for pz in [z_min + 0.5, cz, z_max - 0.5]:
		var pil := _box(Vector3(0.26, 2.15, 0.9), upper)
		pil.position = Vector3(x_pos, 2.28, pz)
		add_child(pil)

	var mullion_mat := _mat(Color(0.95, 0.94, 0.90), 0.42)
	var glass_mat := _glass_mat()
	for wz in [z_min + 2.2, z_max - 2.2]:
		var glass := _box(Vector3(0.04, 2.08, 2.8), glass_mat)
		glass.position = Vector3(x_pos, 2.26, wz)
		glass.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(glass)
		var vm := _box(Vector3(0.12, 2.10, 0.08), mullion_mat)
		vm.position = Vector3(x_pos, 2.26, wz)
		add_child(vm)
		var hm := _box(Vector3(0.12, 0.08, 2.8), mullion_mat)
		hm.position = Vector3(x_pos, 2.50, wz)
		add_child(hm)


func _build_doors_and_signs() -> void:
	var door_configs := [
		{ "x": -5.0, "color": Color(0.08, 0.48, 0.42), "fallback": "فصل ١" },
		{ "x": 5.0, "color": Color(0.84, 0.40, 0.25), "fallback": "فصل ٢" },
	]
	var gold_border := _mat(Color(0.95, 0.76, 0.18), 0.30)
	gold_border.metallic = 0.40

	for cfg in door_configs:
		var dx: float = cfg["x"]
		var door := SchoolDoor.new()
		door.position = Vector3(dx, 0.0, -3.5)
		door.build(cfg["color"], false)
		_school_interior_root.add_child(door)
		doors.append(door)

		var plaque := _box(Vector3(2.20, 0.56, 0.10), _mat(cfg["color"], 0.40))
		plaque.position = Vector3(dx, 2.94, -3.33)
		plaque.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_school_interior_root.add_child(plaque)

		var border := _box(Vector3(2.32, 0.65, 0.06), gold_border)
		border.position = Vector3(dx, 2.94, -3.36)
		border.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_school_interior_root.add_child(border)

		var lbl := _make_label3d(cfg["fallback"], _bold_font, 52, Color(1.0, 0.99, 0.95))
		lbl.pixel_size = 0.0058
		lbl.position = Vector3(dx, 2.94, -3.26)
		_school_interior_root.add_child(lbl)
		_door_sign_labels.append(lbl)

	# Wide double-leaf sunlit exit door at corridor east end leading to «ساحة الألعاب»
	var yard_door := SchoolDoor.new()
	yard_door.position = Vector3(12.0, 0.0, 0.85)
	yard_door.rotation.y = -PI * 0.5
	yard_door.build(Color(0.08, 0.52, 0.40), true)
	add_child(yard_door)
	doors.append(yard_door)

	var yard_sign_mat := _mat(Color(0.08, 0.48, 0.38), 0.40)
	for side_x in [11.80, 12.20]:
		var yaw := -PI * 0.5 if side_x < 12.0 else PI * 0.5
		var sroot := Node3D.new()
		sroot.position = Vector3(side_x, 3.12, 0.85)
		sroot.rotation.y = yaw
		var sign_parent: Node3D = _school_interior_root if side_x < 12.0 else self
		sign_parent.add_child(sroot)

		var bdr := _box(Vector3(3.18, 0.74, 0.06), gold_border)
		bdr.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		sroot.add_child(bdr)
		var bg := _box(Vector3(3.04, 0.62, 0.09), yard_sign_mat)
		bg.position = Vector3(0.0, 0.0, 0.02)
		bg.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		sroot.add_child(bg)
		var lbl := _make_label3d("ساحة الألعاب", _bold_font, 60, Color(1.0, 0.99, 0.94))
		lbl.position = Vector3(0.0, 0.0, 0.09)
		sroot.add_child(lbl)


func _build_corridor_props() -> void:
	# Richer woven runner rug leading to «ساحة الألعاب»
	var rug_tex := _make_rug_texture(Color(0.13, 0.37, 0.34), Color(0.88, 0.69, 0.22), Color(0.19, 0.45, 0.41))
	var rug_mat := StandardMaterial3D.new()
	rug_mat.albedo_texture = rug_tex
	rug_mat.roughness = 0.95
	var rug := _box(Vector3(21.2, 0.022, 1.38), rug_mat)
	rug.position = Vector3(0.5, 0.012, 0.85)
	rug.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_school_interior_root.add_child(rug)

	# Center wall welcome crest + wall clock + Arabic motivational posters
	var gold_border := _mat(Color(0.95, 0.76, 0.18), 0.28)
	gold_border.metallic = 0.45
	var crest_bg := _box(Vector3(3.1, 0.74, 0.08), _mat(Color(0.07, 0.42, 0.36), 0.42))
	crest_bg.position = Vector3(0.0, 2.22, -3.34)
	crest_bg.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_school_interior_root.add_child(crest_bg)
	var crest_border := _box(Vector3(3.24, 0.86, 0.05), gold_border)
	crest_border.position = Vector3(0.0, 2.22, -3.36)
	crest_border.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_school_interior_root.add_child(crest_border)
	var crest_lbl := _make_label3d("مدرسة رفيق", _bold_font, 62, Color(1.0, 0.98, 0.90))
	crest_lbl.position = Vector3(0.0, 2.22, -3.28)
	_school_interior_root.add_child(crest_lbl)

	_build_wall_clock(Vector3(0.0, 3.22, -3.33), 0.0, _school_interior_root)
	_build_poster(Vector3(-2.65, 2.15, -3.34), 0.0, Color(0.13, 0.56, 0.46), "العلم نور", _school_interior_root)
	_build_poster(Vector3(2.65, 2.15, -3.34), 0.0, Color(0.88, 0.52, 0.16), "ساحة الألعاب\nمن اليمين", _school_interior_root)
	_build_poster(Vector3(11.82, 2.55, 7.8), -PI * 0.5, Color(0.84, 0.38, 0.26), "أنت بطل رفيق", _school_interior_root)

	# Brushed metallic locker banks along north corridor flanks & west wall
	_build_locker_bank(Vector3(-9.7, 0.0, -3.08), 0.0, 4, Color(0.10, 0.48, 0.44), Color(0.92, 0.68, 0.16), _school_interior_root)
	_build_locker_bank(Vector3(7.1, 0.0, -3.08), 0.0, 4, Color(0.84, 0.42, 0.25), Color(0.14, 0.52, 0.46), _school_interior_root)
	_build_locker_bank(Vector3(-11.55, 0.0, -1.2), PI * 0.5, 5, Color(0.12, 0.50, 0.45), Color(0.90, 0.66, 0.18), _school_interior_root)

	_build_bench(Vector3(0.0, 0.0, -2.85), 0.0, _school_interior_root)
	# Honor board («لوحة الشرف») on the corridor's west end wall — a main wall
	# every student passes, instead of floating behind the subject doors.
	_build_trophy_shelf(Vector3(-11.62, 0.0, 1.6), _school_interior_root, PI * 0.5)

	var corridor_plants: Array[Vector3] = [
		Vector3(-3.65, 0.0, -2.95),
		Vector3(3.65, 0.0, -2.95),
		Vector3(-11.0, 0.0, -2.95),
		Vector3(11.1, 0.0, -2.65),
		Vector3(11.1, 0.0, 3.85),
		Vector3(-11.2, 0.0, 9.85),
		Vector3(11.2, 0.0, 9.85),
	]
	_build_potted_plant_batch(corridor_plants, _school_interior_root)


func _build_trophy_shelf(pos: Vector3, visual_parent: Node3D = self, yaw: float = PI) -> void:
	var root := Node3D.new()
	root.position = pos
	root.rotation.y = yaw
	visual_parent.add_child(root)

	var back_mat := _mat(Color(0.08, 0.36, 0.32), 0.62)
	var gold := _mat(Color(0.98, 0.80, 0.18), 0.22)
	gold.metallic = 0.72
	var silver := _mat(Color(0.86, 0.90, 0.94), 0.22)
	silver.metallic = 0.72
	var bronze := _mat(Color(0.82, 0.50, 0.24), 0.28)
	bronze.metallic = 0.62

	var cabinet := _box(Vector3(2.30, 2.05, 0.48), _wood_dark_mat)
	cabinet.position = Vector3(0.0, 1.025, 0.0)
	root.add_child(cabinet)

	var inset := _box(Vector3(2.04, 1.18, 0.06), back_mat)
	inset.position = Vector3(0.0, 1.32, 0.20)
	inset.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(inset)

	for sy in [0.76, 1.24, 1.72]:
		var plank := _box(Vector3(2.06, 0.06, 0.34), _wood_dark_mat)
		plank.position = Vector3(0.0, sy, 0.14)
		plank.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		root.add_child(plank)

	var trophy_spots := [
		[Vector3(-0.62, 1.44, 0.22), gold, 1.05],
		[Vector3(0.0, 1.47, 0.22), gold, 1.22],
		[Vector3(0.62, 1.43, 0.22), silver, 1.00],
		[Vector3(-0.48, 0.95, 0.22), bronze, 0.90],
		[Vector3(0.48, 0.95, 0.22), silver, 0.90],
	]
	for ts in trophy_spots:
		var tpos: Vector3 = ts[0]
		var tmat: Material = ts[1]
		var tsc: float = ts[2]
		var cup := _cyl(0.11 * tsc, 0.18 * tsc, tmat)
		cup.position = tpos
		cup.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		root.add_child(cup)
		var base := _box(Vector3(0.14 * tsc, 0.07, 0.14 * tsc), _wood_dark_mat)
		base.position = tpos + Vector3(0.0, -0.12 * tsc, 0.0)
		base.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		root.add_child(base)

	var hdr := _box(Vector3(1.85, 0.34, 0.08), _mat(Color(0.08, 0.44, 0.38), 0.42))
	hdr.position = Vector3(0.0, 2.26, 0.18)
	hdr.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(hdr)
	var lbl := _make_label3d("لوحة الشرف", _bold_font, 42, Color(1.0, 0.96, 0.80))
	lbl.position = Vector3(0.0, 2.26, 0.25)
	root.add_child(lbl)

	_add_contact_shadow_at(pos + Vector3(0.0, 0.016, -0.10), Vector2(2.55, 0.85), visual_parent)
	var shelf_col := Vector3(0.56, 2.1, 2.35) if absf(sin(yaw)) > 0.5 else Vector3(2.35, 2.1, 0.56)
	_add_collider_only(pos + Vector3(0.0, 1.05, 0.0), shelf_col)


func _build_classroom(
	idx: int,
	center_x: float,
	theme_color: Color,
	accent_color: Color,
	fallback_title: String,
	teacher_name: String,
	teacher_style: String
) -> void:
	var side_sign := 1.0 if idx == 0 else -1.0
	var board_x := center_x + 0.95 * side_sign
	var teacher_x := center_x - 2.15 * side_sign
	var t_desk_x := center_x + 2.45 * side_sign

	# Whiteboard on far wall (matte-gloss ceramic, below glow threshold so never washed out)
	var board_frame := _box(Vector3(4.35, 1.82, 0.10), _wood_dark_mat)
	board_frame.position = Vector3(board_x, 2.38, -12.84)
	board_frame.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_school_interior_root.add_child(board_frame)

	var board_face_mat := _mat(Color(0.93, 0.95, 0.93), 0.24)
	board_face_mat.metallic_specular = 0.55
	var board_face := _box(Vector3(4.10, 1.58, 0.06), board_face_mat)
	board_face.position = Vector3(board_x, 2.38, -12.79)
	board_face.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_school_interior_root.add_child(board_face)

	var board_header := _box(Vector3(4.10, 0.36, 0.07), _mat(theme_color, 0.44))
	board_header.position = Vector3(board_x, 2.99, -12.78)
	board_header.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_school_interior_root.add_child(board_header)

	var board_title := _make_label3d(fallback_title, _bold_font, 52, Color(1.0, 0.99, 0.96))
	board_title.pixel_size = 0.0058
	board_title.position = Vector3(board_x, 2.99, -12.72)
	_school_interior_root.add_child(board_title)
	_board_title_labels.append(board_title)

	# Real readable board text (was 3 decorative placeholder bars): a welcome
	# line + how-to-play line, updated per subject by apply_subjects /
	# set_classroom_subject. Dark ink on the white board, no glow wash-out.
	var board_lines: Array[Label3D] = []
	for li in range(2):
		var bl := _make_label3d(
			"أهلًا بكم في الفصل" if li == 0 else "قرّب من الأستاذ واضغط E لبدء الأسئلة",
			_bold_font, 40, Color(0.07, 0.24, 0.23))
		bl.pixel_size = 0.0048
		bl.outline_size = 3
		bl.outline_modulate = Color(1.0, 1.0, 1.0, 0.85)
		bl.position = Vector3(board_x, 2.42 - float(li) * 0.34, -12.72)
		_school_interior_root.add_child(bl)
		board_lines.append(bl)
	_board_line_labels.append(board_lines)

	var tray_mat := _mat(Color(0.76, 0.78, 0.80), 0.32)
	tray_mat.metallic = 0.35
	var tray := _box(Vector3(1.7, 0.06, 0.14), tray_mat)
	tray.position = Vector3(board_x, 1.48, -12.74)
	tray.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_school_interior_root.add_child(tray)
	var marker_colors := [Color(0.1, 0.45, 0.85), Color(0.85, 0.2, 0.2), Color(0.1, 0.65, 0.35)]
	for mi in range(3):
		var mk := _box(Vector3(0.16, 0.03, 0.03), _mat(marker_colors[mi], 0.28))
		mk.position = Vector3(board_x - 0.28 + mi * 0.28, 1.53, -12.72)
		mk.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_school_interior_root.add_child(mk)

	# Classroom woven rug
	var rug_tex := _make_rug_texture(theme_color.darkened(0.1), accent_color.darkened(0.08), theme_color.lightened(0.10))
	var rug_mat := StandardMaterial3D.new()
	rug_mat.albedo_texture = rug_tex
	rug_mat.roughness = 0.95
	var rug := _box(Vector3(4.6, 0.022, 2.6), rug_mat)
	rug.position = Vector3(center_x, 0.012, -10.4)
	rug.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_school_interior_root.add_child(rug)

	_build_teacher_desk(Vector3(t_desk_x, 0.0, -10.85), theme_color, _school_interior_root)

	var teacher := TeacherNPC.new()
	teacher.position = Vector3(teacher_x, 0.0, -10.55)
	teacher.rotation.y = 0.0
	teacher.build(teacher_name, idx, teacher_style, theme_color, accent_color, _bold_font)
	_school_interior_root.add_child(teacher)
	teachers.append(teacher)

	for sx in [-3.15, 3.15]:
		for sz in [-6.0, -8.2]:
			_build_student_desk_and_chair(Vector3(center_x + sx, 0.0, sz), accent_color, _school_interior_root)

	var shelf_x := -0.55 if idx == 0 else 0.55
	var shelf_rot := -PI * 0.5 if idx == 0 else PI * 0.5
	_build_bookshelf(Vector3(shelf_x, 0.0, -8.5), shelf_rot, _school_interior_root)

	var div_wall_x := -0.18 if idx == 0 else 0.18
	var div_rot := -PI * 0.5 if idx == 0 else PI * 0.5
	var poster_text := "بالعلم نرتقي" if idx == 0 else "فكّر وأبدع"
	_build_poster(Vector3(div_wall_x, 2.20, -5.6), div_rot, accent_color, poster_text, _school_interior_root)
	_build_wall_clock(Vector3(center_x + 3.85 * side_sign, 3.05, -12.83), 0.0, _school_interior_root)

	var plant_x := center_x - 4.8 if idx == 0 else center_x + 4.8
	_build_potted_plant_batch([Vector3(plant_x, 0.0, -11.9)], _school_interior_root)


## The south classrooms wing behind the subject portal doors: a real,
## enclosed, furnished classroom hall (board, teacher desk, student desks,
## bookshelves) so every portal door opens onto an actual room — the same
## construction language as the two north classrooms.
func _build_south_wing() -> void:
	var teal := Color(0.08, 0.48, 0.42)
	var orange := Color(0.84, 0.38, 0.24)

	# Woven rugs under the two desk rows
	var rug_tex_a := _make_rug_texture(Color(0.13, 0.37, 0.34), Color(0.88, 0.69, 0.22), Color(0.19, 0.45, 0.41))
	var rug_mat_a := StandardMaterial3D.new()
	rug_mat_a.albedo_texture = rug_tex_a
	rug_mat_a.roughness = 0.95
	var rug_a := _box(Vector3(19.6, 0.022, 2.7), rug_mat_a)
	rug_a.position = Vector3(0.0, 0.012, 5.75)
	rug_a.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_school_interior_root.add_child(rug_a)
	var rug_tex_b := _make_rug_texture(Color(0.55, 0.30, 0.16), Color(0.92, 0.72, 0.24), Color(0.62, 0.38, 0.20))
	var rug_mat_b := StandardMaterial3D.new()
	rug_mat_b.albedo_texture = rug_tex_b
	rug_mat_b.roughness = 0.95
	var rug_b := _box(Vector3(19.6, 0.022, 2.7), rug_mat_b)
	rug_b.position = Vector3(0.0, 0.012, 7.65)
	rug_b.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_school_interior_root.add_child(rug_b)

	# Student desks in two rows, all facing the south board & teacher desk
	var accents := [teal, orange]
	var di := 0
	for rz in [5.75, 7.65]:
		for dx in [-8.6, -5.7, -2.9, 2.9, 5.7, 8.6]:
			_build_student_desk_and_chair(Vector3(dx, 0.0, rz), accents[di % 2], _school_interior_root, PI)
			di += 1

	# Teacher desk at the south end, facing the class (-Z)
	_build_teacher_desk(Vector3(0.0, 0.0, 9.35), teal, _school_interior_root, PI)

	# Whiteboard on the south wall's solid center pillar, facing the class
	var board_frame := _box(Vector3(2.72, 1.62, 0.08), _wood_dark_mat)
	board_frame.position = Vector3(0.0, 2.22, 10.31)
	board_frame.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_school_interior_root.add_child(board_frame)
	var board_face_mat := _mat(Color(0.97, 0.97, 0.94), 0.34)
	var board_face := _box(Vector3(2.52, 1.42, 0.06), board_face_mat)
	board_face.position = Vector3(0.0, 2.22, 10.27)
	board_face.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_school_interior_root.add_child(board_face)
	var board_title := _make_label3d("فصول رفيق", _bold_font, 52, Color(0.10, 0.32, 0.30))
	board_title.pixel_size = 0.0058
	board_title.rotation.y = PI
	board_title.position = Vector3(0.0, 2.52, 10.22)
	_school_interior_root.add_child(board_title)
	var board_line := _make_label3d("ادخل من أي باب مادة وابدأ أسئلة فصلك", _font, 36, Color(0.16, 0.22, 0.22))
	board_line.pixel_size = 0.0046
	board_line.width = 2.35 / board_line.pixel_size
	board_line.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	board_line.rotation.y = PI
	board_line.position = Vector3(0.0, 2.02, 10.22)
	_school_interior_root.add_child(board_line)

	# Bookshelves along both side walls of the wing
	_build_bookshelf(Vector3(-11.5, 0.0, 6.2), PI * 0.5, _school_interior_root)
	_build_bookshelf(Vector3(-11.5, 0.0, 8.9), PI * 0.5, _school_interior_root)
	_build_bookshelf(Vector3(11.5, 0.0, 6.2), -PI * 0.5, _school_interior_root)
	_build_bookshelf(Vector3(11.5, 0.0, 8.9), -PI * 0.5, _school_interior_root)

	# Poster on the wing's west wall
	_build_poster(Vector3(-11.82, 2.55, 7.8), PI * 0.5, Color(0.13, 0.56, 0.46), "اقرأ كل يوم", _school_interior_root)


func _build_games_yard() -> void:
	var wood_mat := _wood_prop_mat
	var cream_mat := _make_plaster_mat(Color(0.95, 0.92, 0.85), 0.68, 0.16)
	var gold_mat := _mat(Color(0.96, 0.76, 0.16), 0.26)
	gold_mat.metallic = 0.48
	var dark_mat := _mat(Color(0.18, 0.24, 0.28), 0.46)
	dark_mat.metallic = 0.22
	var fence_teal := _mat(Color(0.08, 0.45, 0.39), 0.42)
	fence_teal.metallic = 0.18
	var curb_mat := _make_plaster_mat(Color(0.75, 0.68, 0.56), 0.80, 0.24)
	var trunk_mat := _make_bark_mat()
	var leaf_a := _make_foliage_mat(Color(0.16, 0.56, 0.30))
	var leaf_b := _make_foliage_mat(Color(0.27, 0.68, 0.34))

	# 1. Paved outdoor yard surface with richer warm sandstone tone (deep contrast under bright sun)
	var pave_tex := _make_paving_texture(Color(0.61, 0.54, 0.44), Color(0.54, 0.47, 0.38), Color(0.38, 0.33, 0.27))
	var pave_mat := StandardMaterial3D.new()
	pave_mat.albedo_texture = pave_tex
	pave_mat.normal_enabled = true
	pave_mat.normal_texture = _stone_normal_tex
	pave_mat.normal_scale = 0.30
	pave_mat.uv1_scale = Vector3(18.0, 16.0, 1.0)
	pave_mat.roughness = 0.78
	_add_solid_box(Vector3(32.6, -0.10, 0.5), Vector3(41.4, 0.20, 37.2), pave_mat, self, false)

	var welcome_mat := _box(Vector3(2.8, 0.02, 3.2), _mat(Color(0.11, 0.48, 0.40), 0.86))
	welcome_mat.position = Vector3(13.6, 0.012, 0.85)
	welcome_mat.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(welcome_mat)

	# 2. Central Football Pitch with richer turf grain + glossy crisp painted lines
	var pitch_pair := _make_pitch_textures()
	var pitch_mat := StandardMaterial3D.new()
	pitch_mat.albedo_texture = pitch_pair["albedo"]
	pitch_mat.roughness_texture = pitch_pair["roughness"]
	pitch_mat.roughness = 1.0
	pitch_mat.metallic_specular = 0.55
	var pitch := _box(Vector3(18.0, 0.03, 11.2), pitch_mat)
	pitch.position = Vector3(31.8, 0.016, 0.85)
	pitch.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_yard_detail_root.add_child(pitch)

	var border_n := _box(Vector3(18.5, 0.05, 0.24), curb_mat)
	border_n.position = Vector3(31.8, 0.025, -4.87)
	border_n.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_yard_detail_root.add_child(border_n)
	var border_s := _box(Vector3(18.5, 0.05, 0.24), curb_mat)
	border_s.position = Vector3(31.8, 0.025, 6.57)
	border_s.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_yard_detail_root.add_child(border_s)

	# 3. Two Football Goals
	_build_football_goal(Vector3(22.8, 0.0, 0.85), 1.0, _yard_detail_root)
	_build_football_goal(Vector3(40.8, 0.0, 0.85), -1.0, _yard_detail_root)

	# 4. 13 Game Stations arranged in a spacious U-arc around the pitch
	var placements := [
		{ "pos": Vector3(18.4, 0.0, -12.6), "yaw": 0.0 },
		{ "pos": Vector3(24.9, 0.0, -12.6), "yaw": 0.0 },
		{ "pos": Vector3(31.4, 0.0, -12.6), "yaw": 0.0 },
		{ "pos": Vector3(37.9, 0.0, -12.6), "yaw": 0.0 },
		{ "pos": Vector3(44.4, 0.0, -12.6), "yaw": 0.0 },
		{ "pos": Vector3(48.2, 0.0, -5.4), "yaw": -PI * 0.5 },
		{ "pos": Vector3(48.2, 0.0, 0.85), "yaw": -PI * 0.5 },
		{ "pos": Vector3(48.2, 0.0, 7.1), "yaw": -PI * 0.5 },
		{ "pos": Vector3(44.4, 0.0, 14.2), "yaw": PI },
		{ "pos": Vector3(37.9, 0.0, 14.2), "yaw": PI },
		{ "pos": Vector3(31.4, 0.0, 14.2), "yaw": PI },
		{ "pos": Vector3(24.9, 0.0, 14.2), "yaw": PI },
		{ "pos": Vector3(18.4, 0.0, 14.2), "yaw": PI },
	]

	for i in range(GAME_STATIONS.size()):
		var data: Dictionary = GAME_STATIONS[i]
		var pl: Dictionary = placements[i]
		var st := GameStation.new()
		st.position = pl["pos"]
		st.rotation.y = float(pl["yaw"])
		st.build(
			i,
			str(data["title"]),
			str(data["href"]),
			str(data["desc"]),
			data["color"],
			str(data["icon"]),
			_bold_font,
			wood_mat,
			cream_mat,
			gold_mat,
			dark_mat
		)
		_yard_detail_root.add_child(st)
		stations.append(st)

		var is_side := absf(sin(float(pl["yaw"]))) > 0.5
		var half_x := 1.05 if is_side else 1.60
		var half_z := 1.60 if is_side else 1.05
		var p: Vector3 = pl["pos"]
		_ball_obstacles.append(Rect2(p.x - half_x, p.z - half_z, half_x * 2.0, half_z * 2.0))

	# 5. Outdoor Yard Benches along pitch sidelines
	var yard_benches := [
		[Vector3(27.5, 0.0, -6.9), 0.0],
		[Vector3(36.0, 0.0, -6.9), 0.0],
		[Vector3(27.5, 0.0, 8.6), PI],
		[Vector3(36.0, 0.0, 8.6), PI],
	]
	for yb in yard_benches:
		var bpos: Vector3 = yb[0]
		_build_bench(bpos, float(yb[1]), _yard_detail_root)
		_ball_obstacles.append(Rect2(bpos.x - 1.15, bpos.z - 0.35, 2.30, 0.70))

	# 6. Stylized Yard Trees batched via MultiMesh (with colliders & contact shadows)
	var yard_trees := [
		{ "pos": Vector3(14.5, 0.0, -15.6), "s": 0.94 },
		{ "pos": Vector3(50.6, 0.0, -15.6), "s": 0.96 },
		{ "pos": Vector3(50.6, 0.0, 16.6), "s": 0.94 },
		{ "pos": Vector3(14.5, 0.0, 16.6), "s": 0.92 },
		{ "pos": Vector3(13.8, 0.0, -10.8), "s": 0.90 },
		{ "pos": Vector3(13.8, 0.0, 11.8), "s": 0.90 },
	]
	_build_tree_batch(yard_trees, trunk_mat, leaf_a, leaf_b, true, _yard_detail_root)
	for yt in yard_trees:
		var tp: Vector3 = yt["pos"]
		_ball_obstacles.append(Rect2(tp.x - 0.45, tp.z - 0.45, 0.90, 0.90))

	# 6b. Instanced grass tufts & colorful flowers around yard corners/perimeter (2 draw calls total, quality-gated!)
	_build_yard_grass_and_flowers(yard_trees)

	# 7. Yard Perimeter Fence
	_build_fence_run(Vector3(12.2, 0.0, -17.8), Vector3(52.8, 0.0, -17.8), curb_mat, fence_teal, gold_mat, _yard_detail_root)
	_build_fence_run(Vector3(12.2, 0.0, 18.8), Vector3(52.8, 0.0, 18.8), curb_mat, fence_teal, gold_mat, _yard_detail_root)
	_build_fence_run(Vector3(52.8, 0.0, -17.8), Vector3(52.8, 0.0, 18.8), curb_mat, fence_teal, gold_mat, _yard_detail_root)
	_build_fence_run(Vector3(12.15, 0.0, -17.8), Vector3(12.15, 0.0, -13.0), curb_mat, fence_teal, gold_mat, _yard_detail_root)
	_build_fence_run(Vector3(12.15, 0.0, 10.4), Vector3(12.15, 0.0, 18.8), curb_mat, fence_teal, gold_mat, _yard_detail_root)

	# 8. Kickable Soccer Ball
	soccer_ball = SoccerBall.new()
	soccer_ball.yard_min = Vector2(12.9, -17.1)
	soccer_ball.yard_max = Vector2(52.0, 18.0)
	soccer_ball.pitch_x_min = 22.8
	soccer_ball.pitch_x_max = 40.8
	soccer_ball.goal_z_center = 0.85
	soccer_ball.goal_half_w = 1.65
	soccer_ball.goal_depth = 1.15
	soccer_ball.obstacles = _ball_obstacles
	_yard_detail_root.add_child(soccer_ball)
	soccer_ball.build(Vector3(31.8, 0.28, 0.85))


func _build_yard_grass_and_flowers(yard_trees: Array) -> void:
	var grass_spots: Array[Vector3] = []
	var flower_spots: Array[Vector3] = []

	# Clusters around the 6 yard trees + along the north/south/east fence planters & outer lawn edge
	var rng := RandomNumberGenerator.new()
	rng.seed = 424242
	for yt in yard_trees:
		var base: Vector3 = yt["pos"]
		for _i in range(10):
			var ang := rng.randf_range(0.0, TAU)
			var rad := rng.randf_range(0.55, 1.55)
			var pt := base + Vector3(cos(ang) * rad, 0.0, sin(ang) * rad)
			if pt.x > 12.6 and pt.x < 52.2 and pt.z > -17.4 and pt.z < 18.3:
				grass_spots.append(pt)
		for _j in range(5):
			var ang := rng.randf_range(0.0, TAU)
			var rad := rng.randf_range(0.65, 1.65)
			var pt := base + Vector3(cos(ang) * rad, 0.0, sin(ang) * rad)
			if pt.x > 12.6 and pt.x < 52.2 and pt.z > -17.4 and pt.z < 18.3:
				flower_spots.append(pt)

	# Along outer fence edge (north, south, east) for cheerful color framing the yard
	for fx in range(15, 52, 2):
		grass_spots.append(Vector3(float(fx) + rng.randf_range(-0.4, 0.4), 0.0, -17.25))
		grass_spots.append(Vector3(float(fx) + rng.randf_range(-0.4, 0.4), 0.0, 18.25))
		if fx % 4 == 1:
			flower_spots.append(Vector3(float(fx) + rng.randf_range(-0.3, 0.3), 0.0, -17.05))
			flower_spots.append(Vector3(float(fx) + rng.randf_range(-0.3, 0.3), 0.0, 18.05))
	for fz in range(-15, 17, 2):
		grass_spots.append(Vector3(52.2, 0.0, float(fz) + rng.randf_range(-0.4, 0.4)))
		if absi(fz) % 4 == 1:
			flower_spots.append(Vector3(51.95, 0.0, float(fz)))

	# Grass tufts MultiMesh (1 draw call)
	var grass_mm := MultiMesh.new()
	grass_mm.transform_format = MultiMesh.TRANSFORM_3D
	grass_mm.use_colors = true
	var tuft_mesh := CylinderMesh.new()
	tuft_mesh.top_radius = 0.02
	tuft_mesh.bottom_radius = 0.14
	tuft_mesh.height = 0.34
	tuft_mesh.radial_segments = 6
	grass_mm.mesh = tuft_mesh
	_yard_grass_total = grass_spots.size()
	grass_mm.instance_count = _yard_grass_total
	for i in range(_yard_grass_total):
		var sc := rng.randf_range(0.75, 1.35)
		var b := Basis(Vector3.UP, rng.randf_range(0.0, TAU)).scaled(Vector3(sc, sc * rng.randf_range(0.8, 1.25), sc))
		grass_mm.set_instance_transform(i, Transform3D(b, grass_spots[i] + Vector3(0.0, 0.14 * sc, 0.0)))
		var gcol := Color(0.22, 0.64, 0.28) if i % 2 == 0 else Color(0.32, 0.72, 0.32)
		grass_mm.set_instance_color(i, gcol)

	var grass_mat := StandardMaterial3D.new()
	grass_mat.vertex_color_use_as_albedo = true
	grass_mat.roughness = 0.78
	_yard_grass_mmi = MultiMeshInstance3D.new()
	_yard_grass_mmi.multimesh = grass_mm
	_yard_grass_mmi.material_override = grass_mat
	_yard_grass_mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_yard_detail_root.add_child(_yard_grass_mmi)

	# Colorful flowers MultiMesh (1 draw call)
	var flower_mm := MultiMesh.new()
	flower_mm.transform_format = MultiMesh.TRANSFORM_3D
	flower_mm.use_colors = true
	var fl_mesh := SphereMesh.new()
	fl_mesh.radius = 0.10
	fl_mesh.height = 0.16
	fl_mesh.radial_segments = 8
	fl_mesh.rings = 5
	flower_mm.mesh = fl_mesh
	_yard_flowers_total = flower_spots.size()
	flower_mm.instance_count = _yard_flowers_total
	var palette := [
		Color(1.0, 0.84, 0.18),
		Color(0.98, 0.44, 0.42),
		Color(0.98, 0.96, 0.92),
		Color(0.45, 0.78, 1.0),
		Color(0.92, 0.56, 0.95),
	]
	for i in range(_yard_flowers_total):
		var sc := rng.randf_range(0.8, 1.25)
		var b := Basis.IDENTITY.scaled(Vector3(sc, sc * 0.85, sc))
		flower_mm.set_instance_transform(i, Transform3D(b, flower_spots[i] + Vector3(0.0, 0.18, 0.0)))
		flower_mm.set_instance_color(i, palette[i % palette.size()])

	var fl_mat := StandardMaterial3D.new()
	fl_mat.vertex_color_use_as_albedo = true
	fl_mat.roughness = 0.55
	_yard_flowers_mmi = MultiMeshInstance3D.new()
	_yard_flowers_mmi.multimesh = flower_mm
	_yard_flowers_mmi.material_override = fl_mat
	_yard_flowers_mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_yard_detail_root.add_child(_yard_flowers_mmi)


func _build_tree_batch(
	tree_defs: Array,
	trunk_mat: Material,
	leaf_a: Material,
	leaf_b: Material,
	with_collider: bool,
	visual_parent: Node3D
) -> void:
	if tree_defs.is_empty():
		return
	var count := tree_defs.size()

	# 1) Trunks MultiMesh
	var trunk_mm := MultiMesh.new()
	trunk_mm.transform_format = MultiMesh.TRANSFORM_3D
	var tcyl := CylinderMesh.new()
	tcyl.top_radius = 0.21
	tcyl.bottom_radius = 0.30
	tcyl.height = 2.25
	tcyl.radial_segments = 12
	trunk_mm.mesh = tcyl
	trunk_mm.instance_count = count

	# 2) Richer 5-cluster crowns split into 2 foliage MultiMeshes (base emerald + sunny top clusters)
	var crown_a_mm := MultiMesh.new()
	crown_a_mm.transform_format = MultiMesh.TRANSFORM_3D
	var sph := SphereMesh.new()
	sph.radius = 1.0
	sph.height = 2.0
	sph.radial_segments = 14
	sph.rings = 10
	crown_a_mm.mesh = sph
	crown_a_mm.instance_count = count * 2

	var crown_b_mm := MultiMesh.new()
	crown_b_mm.transform_format = MultiMesh.TRANSFORM_3D
	crown_b_mm.mesh = sph
	crown_b_mm.instance_count = count * 3

	for i in range(count):
		var pos: Vector3 = tree_defs[i]["pos"]
		var sc: float = float(tree_defs[i]["s"])
		var yaw := float(i) * 1.15
		var rot := Basis(Vector3.UP, yaw)

		trunk_mm.set_instance_transform(i, Transform3D(rot.scaled(Vector3(sc, sc, sc)), pos + Vector3(0.0, 1.12 * sc, 0.0)))

		# 2 deeper green core puffs
		var c1_off := rot * Vector3(0.0, 2.75 * sc, 0.0)
		var c2_off := rot * Vector3(-0.58 * sc, 2.45 * sc, -0.32 * sc)
		crown_a_mm.set_instance_transform(i * 2, Transform3D(Basis.IDENTITY.scaled(Vector3(1.30, 1.18, 1.30) * sc), pos + c1_off))
		crown_a_mm.set_instance_transform(i * 2 + 1, Transform3D(Basis.IDENTITY.scaled(Vector3(0.88, 0.82, 0.88) * sc), pos + c2_off))

		# 3 sunlit bright foliage clusters (lush silhouette)
		var b1_off := rot * Vector3(0.68 * sc, 2.48 * sc, 0.28 * sc)
		var b2_off := rot * Vector3(-0.36 * sc, 3.35 * sc, 0.22 * sc)
		var b3_off := rot * Vector3(0.32 * sc, 3.22 * sc, -0.42 * sc)
		crown_b_mm.set_instance_transform(i * 3, Transform3D(Basis.IDENTITY.scaled(Vector3(0.92, 0.86, 0.92) * sc), pos + b1_off))
		crown_b_mm.set_instance_transform(i * 3 + 1, Transform3D(Basis.IDENTITY.scaled(Vector3(0.76, 0.72, 0.76) * sc), pos + b2_off))
		crown_b_mm.set_instance_transform(i * 3 + 2, Transform3D(Basis.IDENTITY.scaled(Vector3(0.72, 0.68, 0.72) * sc), pos + b3_off))

		if with_collider:
			_add_contact_shadow_at(pos + Vector3(0.0, 0.018, 0.0), Vector2(2.7 * sc, 2.7 * sc), visual_parent)
			_add_collider_only(pos + Vector3(0.0, 1.1, 0.0), Vector3(0.75 * sc, 2.2, 0.75 * sc))

	var trunk_mmi := MultiMeshInstance3D.new()
	trunk_mmi.multimesh = trunk_mm
	trunk_mmi.material_override = trunk_mat
	visual_parent.add_child(trunk_mmi)

	var ca_mmi := MultiMeshInstance3D.new()
	ca_mmi.multimesh = crown_a_mm
	ca_mmi.material_override = leaf_a
	visual_parent.add_child(ca_mmi)

	var cb_mmi := MultiMeshInstance3D.new()
	cb_mmi.multimesh = crown_b_mm
	cb_mmi.material_override = leaf_b
	visual_parent.add_child(cb_mmi)


func _build_football_goal(pos: Vector3, open_dir_x: float, visual_parent: Node3D = self) -> void:
	var root := Node3D.new()
	root.position = pos
	visual_parent.add_child(root)

	var post_mat := _mat(Color(0.96, 0.97, 0.98), 0.28)
	post_mat.metallic = 0.22
	var net_mat := StandardMaterial3D.new()
	net_mat.albedo_color = Color(0.95, 0.98, 1.0, 0.42)
	net_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	net_mat.roughness = 0.68
	net_mat.cull_mode = BaseMaterial3D.CULL_DISABLED

	var half_w := 1.72
	var h := 2.15
	var depth := 1.15
	var back_x := -open_dir_x * depth

	for sz in [-half_w, half_w]:
		var fp := _cyl(0.065, h, post_mat)
		fp.position = Vector3(0.0, h * 0.5, sz)
		root.add_child(fp)
		var bp := _cyl(0.055, h, post_mat)
		bp.position = Vector3(back_x, h * 0.5, sz)
		root.add_child(bp)
		var top_side := _cyl(0.055, depth, post_mat)
		top_side.rotation_degrees.z = 90.0
		top_side.position = Vector3(back_x * 0.5, h, sz)
		root.add_child(top_side)
		var snet := _box(Vector3(depth, h, 0.03), net_mat)
		snet.position = Vector3(back_x * 0.5, h * 0.5, sz)
		snet.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		root.add_child(snet)
		_add_collider_only(pos + Vector3(back_x * 0.5, h * 0.5, sz), Vector3(depth + 0.14, h, 0.16))
		_ball_obstacles.append(Rect2(pos.x + minf(0.0, back_x) - 0.08, pos.z + sz - 0.10, depth + 0.16, 0.20))

	var crossbar := _cyl(0.065, half_w * 2.0 + 0.12, post_mat)
	crossbar.rotation_degrees.x = 90.0
	crossbar.position = Vector3(0.0, h, 0.0)
	root.add_child(crossbar)

	var back_bar := _cyl(0.055, half_w * 2.0 + 0.10, post_mat)
	back_bar.rotation_degrees.x = 90.0
	back_bar.position = Vector3(back_x, h, 0.0)
	root.add_child(back_bar)

	var bnet := _box(Vector3(0.03, h, half_w * 2.0), net_mat)
	bnet.position = Vector3(back_x, h * 0.5, 0.0)
	bnet.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(bnet)

	var tnet := _box(Vector3(depth, 0.03, half_w * 2.0), net_mat)
	tnet.position = Vector3(back_x * 0.5, h, 0.0)
	tnet.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(tnet)

	_add_collider_only(pos + Vector3(back_x, h * 0.5, 0.0), Vector3(0.18, h, half_w * 2.0 + 0.14))
	_ball_obstacles.append(Rect2(pos.x + back_x - 0.12, pos.z - half_w - 0.08, 0.24, half_w * 2.0 + 0.16))


func _build_fence_run(p_start: Vector3, p_end: Vector3, curb_mat: Material, rail_mat: Material, cap_mat: Material, visual_parent: Node3D = self) -> void:
	var diff := p_end - p_start
	var length := diff.length()
	if length < 0.2:
		return
	var mid := (p_start + p_end) * 0.5
	var yaw := atan2(diff.x, diff.z)

	var root := Node3D.new()
	root.position = mid
	root.rotation.y = yaw
	visual_parent.add_child(root)

	var curb := _box(Vector3(0.32, 0.36, length), curb_mat)
	curb.position = Vector3(0.0, 0.18, 0.0)
	curb.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(curb)

	for ry in [0.95, 1.62]:
		var rail := _box(Vector3(0.10, 0.10, length), rail_mat)
		rail.position = Vector3(0.0, ry, 0.0)
		rail.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		root.add_child(rail)

	var post_count := maxi(2, int(round(length / 3.4)) + 1)
	var posts_mm := MultiMesh.new()
	posts_mm.transform_format = MultiMesh.TRANSFORM_3D
	var post_box := BoxMesh.new()
	post_box.size = Vector3(0.20, 1.82, 0.20)
	posts_mm.mesh = post_box
	posts_mm.instance_count = post_count

	var caps_mm := MultiMesh.new()
	caps_mm.transform_format = MultiMesh.TRANSFORM_3D
	var cap_box := BoxMesh.new()
	cap_box.size = Vector3(0.26, 0.09, 0.26)
	caps_mm.mesh = cap_box
	caps_mm.instance_count = post_count

	for i in range(post_count):
		var t := float(i) / float(post_count - 1)
		var z_local := lerpf(-length * 0.5, length * 0.5, t)
		posts_mm.set_instance_transform(i, Transform3D(Basis.IDENTITY, Vector3(0.0, 0.91, z_local)))
		caps_mm.set_instance_transform(i, Transform3D(Basis.IDENTITY, Vector3(0.0, 1.86, z_local)))

	var posts_mmi := MultiMeshInstance3D.new()
	posts_mmi.multimesh = posts_mm
	posts_mmi.material_override = rail_mat
	root.add_child(posts_mmi)

	var caps_mmi := MultiMeshInstance3D.new()
	caps_mmi.multimesh = caps_mm
	caps_mmi.material_override = cap_mat
	caps_mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(caps_mmi)

	var sb := StaticBody3D.new()
	sb.position = mid + Vector3(0.0, 1.2, 0.0)
	sb.rotation.y = yaw
	var cs := CollisionShape3D.new()
	var bs := BoxShape3D.new()
	bs.size = Vector3(0.42, 2.4, length)
	cs.shape = bs
	sb.add_child(cs)
	add_child(sb)


func _build_student_desk_and_chair(pos: Vector3, accent: Color, visual_parent: Node3D = self, yaw: float = 0.0) -> void:
	var root := Node3D.new()
	root.position = pos
	root.rotation.y = yaw
	visual_parent.add_child(root)

	var metal := _mat(Color(0.24, 0.30, 0.38), 0.36)
	metal.metallic = 0.45
	var seat_mat := _mat(accent, 0.46)
	var paper := _mat(Color(0.96, 0.96, 0.94), 0.72)
	var cover := _mat(Color(0.10, 0.50, 0.44), 0.50)

	var top := _box(Vector3(1.18, 0.08, 0.68), _wood_prop_mat)
	top.position = Vector3(0.0, 0.74, 0.0)
	root.add_child(top)

	var shelf := _box(Vector3(1.04, 0.16, 0.54), _wood_prop_mat)
	shelf.position = Vector3(0.0, 0.60, 0.0)
	root.add_child(shelf)

	var dleg_mm := MultiMesh.new()
	dleg_mm.transform_format = MultiMesh.TRANSFORM_3D
	var dleg_cyl := CylinderMesh.new()
	dleg_cyl.top_radius = 0.032
	dleg_cyl.bottom_radius = 0.032
	dleg_cyl.height = 0.72
	dleg_cyl.radial_segments = 12
	dleg_mm.mesh = dleg_cyl
	dleg_mm.instance_count = 4
	var dli := 0
	for lx in [-0.52, 0.52]:
		for lz in [-0.27, 0.27]:
			dleg_mm.set_instance_transform(dli, Transform3D(Basis.IDENTITY, Vector3(lx, 0.36, lz)))
			dli += 1
	var dleg_mmi := MultiMeshInstance3D.new()
	dleg_mmi.multimesh = dleg_mm
	dleg_mmi.material_override = metal
	root.add_child(dleg_mmi)

	var nb := _box(Vector3(0.32, 0.025, 0.24), cover)
	nb.position = Vector3(-0.18, 0.795, 0.04)
	nb.rotation_degrees.y = 8.0
	nb.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(nb)
	var pg := _box(Vector3(0.28, 0.028, 0.20), paper)
	pg.position = Vector3(0.22, 0.795, -0.02)
	pg.rotation_degrees.y = -6.0
	pg.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(pg)

	var seat := _box(Vector3(0.48, 0.06, 0.44), seat_mat)
	seat.position = Vector3(0.0, 0.44, 0.62)
	root.add_child(seat)
	var back := _box(Vector3(0.48, 0.38, 0.06), seat_mat)
	back.position = Vector3(0.0, 0.68, 0.82)
	root.add_child(back)
	var cleg_mm := MultiMesh.new()
	cleg_mm.transform_format = MultiMesh.TRANSFORM_3D
	var cleg_cyl := CylinderMesh.new()
	cleg_cyl.top_radius = 0.024
	cleg_cyl.bottom_radius = 0.024
	cleg_cyl.height = 0.44
	cleg_cyl.radial_segments = 12
	cleg_mm.mesh = cleg_cyl
	cleg_mm.instance_count = 4
	var cli := 0
	for cx in [-0.20, 0.20]:
		for cz in [0.44, 0.80]:
			cleg_mm.set_instance_transform(cli, Transform3D(Basis.IDENTITY, Vector3(cx, 0.22, cz)))
			cli += 1
	var cleg_mmi := MultiMeshInstance3D.new()
	cleg_mmi.multimesh = cleg_mm
	cleg_mmi.material_override = metal
	root.add_child(cleg_mmi)

	var desk_off := Vector3(0.0, 0.0, 0.22).rotated(Vector3.UP, yaw)
	_add_contact_shadow_at(pos + Vector3(desk_off.x, 0.015, desk_off.z), Vector2(1.42, 1.48), visual_parent)
	_add_collider_only(pos + Vector3(desk_off.x, 0.5, desk_off.z), Vector3(1.24, 1.0, 1.32))


func _build_teacher_desk(pos: Vector3, accent: Color, visual_parent: Node3D = self, yaw: float = 0.0) -> void:
	var panel := _mat(accent, 0.48)
	var root := Node3D.new()
	root.position = pos
	root.rotation.y = yaw
	visual_parent.add_child(root)

	var top := _box(Vector3(1.65, 0.10, 0.82), _wood_dark_mat)
	top.position = Vector3(0.0, 0.82, 0.0)
	root.add_child(top)
	var body := _box(Vector3(1.52, 0.76, 0.70), _wood_dark_mat)
	body.position = Vector3(0.0, 0.38, 0.0)
	root.add_child(body)
	var front_accent := _box(Vector3(1.32, 0.52, 0.04), panel)
	front_accent.position = Vector3(0.0, 0.42, 0.36)
	front_accent.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(front_accent)

	var b1 := _box(Vector3(0.28, 0.06, 0.22), _mat(Color(0.90, 0.32, 0.26), 0.48))
	b1.position = Vector3(-0.48, 0.90, 0.05)
	b1.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(b1)
	var b2 := _box(Vector3(0.26, 0.06, 0.20), _mat(Color(0.14, 0.56, 0.48), 0.48))
	b2.position = Vector3(-0.46, 0.96, 0.05)
	b2.rotation_degrees.y = 12.0
	b2.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(b2)
	var apple := _sphere(0.075, _mat(Color(0.94, 0.20, 0.18), 0.24))
	apple.position = Vector3(0.45, 0.94, 0.10)
	apple.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(apple)

	_add_contact_shadow_at(pos + Vector3(0.0, 0.015, 0.0), Vector2(1.90, 1.05), visual_parent)
	_add_collider_only(pos + Vector3(0.0, 0.45, 0.0), Vector3(1.68, 0.92, 0.86))


func _build_bookshelf(pos: Vector3, yaw: float, visual_parent: Node3D = self) -> void:
	var root := Node3D.new()
	root.position = pos
	root.rotation.y = yaw
	visual_parent.add_child(root)

	var frame := _box(Vector3(1.80, 1.75, 0.42), _wood_prop_mat)
	frame.position = Vector3(0.0, 0.875, 0.0)
	root.add_child(frame)

	var book_palette := [
		Color(0.10, 0.52, 0.45),
		Color(0.94, 0.70, 0.15),
		Color(0.86, 0.36, 0.26),
	]
	for si in range(3):
		var shelf_y: float = [0.46, 0.96, 1.44][si]
		var row_block := _box(Vector3(1.52, 0.30, 0.26), _mat(book_palette[si], 0.52))
		row_block.position = Vector3(0.0, shelf_y, 0.12)
		row_block.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		root.add_child(row_block)

	var col_size := Vector3(0.55, 1.8, 1.85) if absf(sin(yaw)) > 0.5 else Vector3(1.85, 1.8, 0.55)
	_add_collider_only(pos + Vector3(0.0, 0.9, 0.0), col_size)


func _build_locker_bank(start_pos: Vector3, yaw: float, count: int, color_a: Color, color_b: Color, visual_parent: Node3D = self) -> void:
	var root := Node3D.new()
	root.position = start_pos
	root.rotation.y = yaw
	visual_parent.add_child(root)

	var handle_mat := _mat(Color(0.88, 0.90, 0.92), 0.22)
	handle_mat.metallic = 0.72
	var vent_mat := _mat(Color(0.12, 0.16, 0.18), 0.65)
	var top_trim := _mat(Color(0.28, 0.22, 0.18), 0.55)
	var w := 0.70

	var mat_a := _make_locker_mat(color_a)
	var mat_b := _make_locker_mat(color_b)

	var count_a := (count + 1) >> 1
	var count_b := count >> 1
	var body_box := BoxMesh.new()
	body_box.size = Vector3(w, 1.94, 0.52)

	var body_a_mm := MultiMesh.new()
	body_a_mm.transform_format = MultiMesh.TRANSFORM_3D
	body_a_mm.mesh = body_box
	body_a_mm.instance_count = count_a

	var body_b_mm := MultiMesh.new()
	body_b_mm.transform_format = MultiMesh.TRANSFORM_3D
	body_b_mm.mesh = body_box
	body_b_mm.instance_count = count_b

	var handles_mm := MultiMesh.new()
	handles_mm.transform_format = MultiMesh.TRANSFORM_3D
	var handle_box := BoxMesh.new()
	handle_box.size = Vector3(0.05, 0.18, 0.06)
	handles_mm.mesh = handle_box
	handles_mm.instance_count = count

	var vents_mm := MultiMesh.new()
	vents_mm.transform_format = MultiMesh.TRANSFORM_3D
	var vent_box := BoxMesh.new()
	vent_box.size = Vector3(0.36, 0.03, 0.03)
	vents_mm.mesh = vent_box
	vents_mm.instance_count = count * 2

	var idx_a := 0
	var idx_b := 0
	for i in range(count):
		var lx := i * (w + 0.04)
		if i % 2 == 0:
			body_a_mm.set_instance_transform(idx_a, Transform3D(Basis.IDENTITY, Vector3(lx, 0.97, 0.0)))
			idx_a += 1
		else:
			body_b_mm.set_instance_transform(idx_b, Transform3D(Basis.IDENTITY, Vector3(lx, 0.97, 0.0)))
			idx_b += 1
		handles_mm.set_instance_transform(i, Transform3D(Basis.IDENTITY, Vector3(lx + 0.22, 1.06, 0.28)))
		vents_mm.set_instance_transform(i * 2, Transform3D(Basis.IDENTITY, Vector3(lx, 1.58, 0.27)))
		vents_mm.set_instance_transform(i * 2 + 1, Transform3D(Basis.IDENTITY, Vector3(lx, 1.68, 0.27)))

	var body_a_mmi := MultiMeshInstance3D.new()
	body_a_mmi.multimesh = body_a_mm
	body_a_mmi.material_override = mat_a
	root.add_child(body_a_mmi)

	if count_b > 0:
		var body_b_mmi := MultiMeshInstance3D.new()
		body_b_mmi.multimesh = body_b_mm
		body_b_mmi.material_override = mat_b
		root.add_child(body_b_mmi)

	var handles_mmi := MultiMeshInstance3D.new()
	handles_mmi.multimesh = handles_mm
	handles_mmi.material_override = handle_mat
	handles_mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(handles_mmi)

	var vents_mmi := MultiMeshInstance3D.new()
	vents_mmi.multimesh = vents_mm
	vents_mmi.material_override = vent_mat
	vents_mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(vents_mmi)

	var total_len := count * (w + 0.04)
	var cap := _box(Vector3(total_len + 0.04, 0.06, 0.58), top_trim)
	cap.position = Vector3((total_len - w) * 0.5, 1.97, 0.0)
	cap.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(cap)

	var center_local := Vector3((total_len - w) * 0.5, 0.97, 0.0)
	var center_world := start_pos + Basis(Vector3.UP, yaw) * center_local
	var col_size := Vector3(0.60, 1.98, total_len) if absf(sin(yaw)) > 0.5 else Vector3(total_len, 1.98, 0.60)
	_add_contact_shadow_at(Vector3(center_world.x, 0.015, center_world.z), Vector2(col_size.x + 0.25, col_size.z + 0.25), visual_parent)
	_add_collider_only(center_world, col_size)


func _build_bench(pos: Vector3, yaw: float = 0.0, visual_parent: Node3D = self) -> void:
	var leg_mat := _mat(Color(0.22, 0.28, 0.34), 0.38)
	leg_mat.metallic = 0.42
	var root := Node3D.new()
	root.position = pos
	root.rotation.y = yaw
	visual_parent.add_child(root)

	var seat := _box(Vector3(2.2, 0.09, 0.54), _wood_prop_mat)
	seat.position = Vector3(0.0, 0.46, 0.0)
	root.add_child(seat)
	var leg_mm := MultiMesh.new()
	leg_mm.transform_format = MultiMesh.TRANSFORM_3D
	var leg_box := BoxMesh.new()
	leg_box.size = Vector3(0.10, 0.44, 0.46)
	leg_mm.mesh = leg_box
	leg_mm.instance_count = 2
	leg_mm.set_instance_transform(0, Transform3D(Basis.IDENTITY, Vector3(-0.9, 0.22, 0.0)))
	leg_mm.set_instance_transform(1, Transform3D(Basis.IDENTITY, Vector3(0.9, 0.22, 0.0)))
	var leg_mmi := MultiMeshInstance3D.new()
	leg_mmi.multimesh = leg_mm
	leg_mmi.material_override = leg_mat
	root.add_child(leg_mmi)

	_add_contact_shadow_at(pos + Vector3(0.0, 0.015, 0.0), Vector2(2.45, 0.80), visual_parent)
	_add_collider_only(pos + Vector3(0.0, 0.32, 0.0), Vector3(2.25, 0.64, 0.60))


func _build_potted_plant_batch(positions: Array[Vector3], visual_parent: Node3D = self) -> void:
	if positions.is_empty():
		return
	var count := positions.size()
	var pot_mat := _mat(Color(0.80, 0.42, 0.23), 0.68)
	var soil_mat := _mat(Color(0.28, 0.20, 0.14), 0.92)
	var leaf_a := _make_foliage_mat(Color(0.14, 0.58, 0.32))
	var leaf_b := _make_foliage_mat(Color(0.26, 0.70, 0.38))

	var pot_mm := MultiMesh.new()
	pot_mm.transform_format = MultiMesh.TRANSFORM_3D
	var pot_cyl := CylinderMesh.new()
	pot_cyl.top_radius = 0.26
	pot_cyl.bottom_radius = 0.26
	pot_cyl.height = 0.44
	pot_cyl.radial_segments = 14
	pot_mm.mesh = pot_cyl
	pot_mm.instance_count = count

	var soil_mm := MultiMesh.new()
	soil_mm.transform_format = MultiMesh.TRANSFORM_3D
	var soil_cyl := CylinderMesh.new()
	soil_cyl.top_radius = 0.24
	soil_cyl.bottom_radius = 0.24
	soil_cyl.height = 0.06
	soil_cyl.radial_segments = 12
	soil_mm.mesh = soil_cyl
	soil_mm.instance_count = count

	var unit_sph := SphereMesh.new()
	unit_sph.radius = 1.0
	unit_sph.height = 2.0
	unit_sph.radial_segments = 14
	unit_sph.rings = 10

	var leaf_a_mm := MultiMesh.new()
	leaf_a_mm.transform_format = MultiMesh.TRANSFORM_3D
	leaf_a_mm.mesh = unit_sph
	leaf_a_mm.instance_count = count * 3

	var leaf_b_mm := MultiMesh.new()
	leaf_b_mm.transform_format = MultiMesh.TRANSFORM_3D
	leaf_b_mm.mesh = unit_sph
	leaf_b_mm.instance_count = count * 2

	var shadow_mm := MultiMesh.new()
	shadow_mm.transform_format = MultiMesh.TRANSFORM_3D
	var shadow_pm := PlaneMesh.new()
	shadow_pm.size = Vector2(0.82, 0.82)
	shadow_mm.mesh = shadow_pm
	shadow_mm.instance_count = count

	var offsets_a := [
		[Vector3(0.0, 0.82, 0.0), 0.22],
		[Vector3(-0.18, 0.70, -0.10), 0.17],
		[Vector3(0.14, 0.66, -0.16), 0.17],
	]
	var offsets_b := [
		[Vector3(0.18, 0.68, 0.12), 0.17],
		[Vector3(-0.12, 0.72, 0.18), 0.17],
	]

	for i in range(count):
		var pos := positions[i]
		pot_mm.set_instance_transform(i, Transform3D(Basis.IDENTITY, pos + Vector3(0.0, 0.22, 0.0)))
		soil_mm.set_instance_transform(i, Transform3D(Basis.IDENTITY, pos + Vector3(0.0, 0.44, 0.0)))
		shadow_mm.set_instance_transform(i, Transform3D(Basis.IDENTITY, pos + Vector3(0.0, 0.015, 0.0)))
		for ai in range(3):
			var oa: Vector3 = offsets_a[ai][0]
			var ra: float = offsets_a[ai][1]
			leaf_a_mm.set_instance_transform(i * 3 + ai, Transform3D(Basis.IDENTITY.scaled(Vector3.ONE * ra), pos + oa))
		for bi in range(2):
			var ob: Vector3 = offsets_b[bi][0]
			var rb: float = offsets_b[bi][1]
			leaf_b_mm.set_instance_transform(i * 2 + bi, Transform3D(Basis.IDENTITY.scaled(Vector3.ONE * rb), pos + ob))
		_add_collider_only(pos + Vector3(0.0, 0.55, 0.0), Vector3(0.62, 1.1, 0.62))

	var pot_mmi := MultiMeshInstance3D.new()
	pot_mmi.multimesh = pot_mm
	pot_mmi.material_override = pot_mat
	pot_mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	visual_parent.add_child(pot_mmi)

	var soil_mmi := MultiMeshInstance3D.new()
	soil_mmi.multimesh = soil_mm
	soil_mmi.material_override = soil_mat
	soil_mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	visual_parent.add_child(soil_mmi)

	var leaf_a_mmi := MultiMeshInstance3D.new()
	leaf_a_mmi.multimesh = leaf_a_mm
	leaf_a_mmi.material_override = leaf_a
	leaf_a_mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	visual_parent.add_child(leaf_a_mmi)

	var leaf_b_mmi := MultiMeshInstance3D.new()
	leaf_b_mmi.multimesh = leaf_b_mm
	leaf_b_mmi.material_override = leaf_b
	leaf_b_mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	visual_parent.add_child(leaf_b_mmi)

	var shadow_mmi := MultiMeshInstance3D.new()
	shadow_mmi.multimesh = shadow_mm
	shadow_mmi.material_override = _contact_shadow_mat
	shadow_mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	visual_parent.add_child(shadow_mmi)


func _build_poster(pos: Vector3, yaw: float, bg_color: Color, text_ar: String, visual_parent: Node3D = self) -> void:
	var root := Node3D.new()
	root.position = pos
	root.rotation.y = yaw
	visual_parent.add_child(root)

	var frame := _box(Vector3(1.62, 1.04, 0.05), _mat(Color(0.95, 0.93, 0.87), 0.46))
	frame.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(frame)
	var canvas := _box(Vector3(1.48, 0.90, 0.06), _mat(bg_color, 0.50))
	canvas.position = Vector3(0.0, 0.0, 0.01)
	canvas.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(canvas)

	var lbl := _make_label3d(text_ar, _bold_font, 36 if text_ar.find("\n") != -1 else 44, Color(1.0, 0.99, 0.95))
	lbl.position = Vector3(0.0, 0.02, 0.06)
	root.add_child(lbl)


func _build_wall_clock(pos: Vector3, yaw: float, visual_parent: Node3D = self) -> void:
	var root := Node3D.new()
	root.position = pos
	root.rotation.y = yaw
	visual_parent.add_child(root)

	var rim := _cyl(0.32, 0.08, _mat(Color(0.08, 0.42, 0.36), 0.38))
	rim.rotation_degrees.x = 90.0
	rim.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(rim)
	var face := _cyl(0.27, 0.09, _mat(Color(0.97, 0.96, 0.92), 0.32))
	face.rotation_degrees.x = 90.0
	face.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(face)
	var hand_mat := _mat(Color(0.14, 0.16, 0.20), 0.28)
	var h_hand := _box(Vector3(0.03, 0.14, 0.02), hand_mat)
	h_hand.position = Vector3(0.0, 0.05, 0.055)
	h_hand.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(h_hand)
	var m_hand := _box(Vector3(0.16, 0.024, 0.02), _mat(Color(0.88, 0.30, 0.22), 0.28))
	m_hand.position = Vector3(0.07, 0.0, 0.058)
	m_hand.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(m_hand)


func _make_label3d(txt: String, fnt: Font, fsize: int, col: Color) -> Label3D:
	var lbl := Label3D.new()
	lbl.text = txt
	lbl.font = fnt
	lbl.font_size = fsize
	lbl.pixel_size = 0.0050
	lbl.modulate = col
	lbl.outline_size = 9
	lbl.outline_modulate = Color(0.06, 0.14, 0.14, 0.92)
	lbl.text_direction = TextServer.DIRECTION_RTL
	lbl.language = "ar"
	lbl.shaded = false
	# Single-sided: text can never be read mirrored from behind a sign —
	# from the back a label is simply not rendered (root fix for the
	# «كتابة معكوسة من ورا» complaint on every world label).
	lbl.double_sided = false
	return lbl


# ============================================================================
# Procedural Materials & Textures (Zero-Cost, Richer Surface Detail)
# ============================================================================

func _make_plaster_mat(color: Color, rough: float, norm_scale: float) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = rough
	m.normal_enabled = true
	m.normal_texture = _wall_normal_tex
	m.normal_scale = norm_scale
	m.uv1_scale = Vector3(6.0, 3.0, 1.0)
	return m


func _make_locker_mat(color: Color) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.albedo_texture = _locker_tex
	m.metallic = 0.34
	m.roughness = 0.34
	m.metallic_specular = 0.62
	return m


func _make_bark_mat() -> StandardMaterial3D:
	var img := Image.create(64, 64, false, Image.FORMAT_RGBA8)
	for y in range(64):
		for x in range(64):
			var ridge := sin(float(x) * 0.65 + sin(float(y) * 0.18) * 1.4) * 0.5 + 0.5
			var n := _hash2(x, y) * 0.06
			var c := Color(0.40, 0.25, 0.14).lerp(Color(0.52, 0.35, 0.21), ridge * 0.72 + n)
			img.set_pixel(x, y, c)
	var m := StandardMaterial3D.new()
	m.albedo_texture = ImageTexture.create_from_image(img)
	m.normal_enabled = true
	m.normal_texture = _wood_normal_tex
	m.normal_scale = 0.45
	m.roughness = 0.86
	return m


func _make_foliage_mat(color: Color) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = 0.74
	m.rim_enabled = true
	m.rim = 0.34
	m.rim_tint = 0.55
	return m


func _make_contact_shadow_mat() -> StandardMaterial3D:
	var img := Image.create(32, 32, false, Image.FORMAT_RGBA8)
	for y in range(32):
		for x in range(32):
			var dx := (float(x) + 0.5) / 16.0 - 1.0
			var dy := (float(y) + 0.5) / 16.0 - 1.0
			var d := sqrt(dx * dx + dy * dy)
			var a := clampf(1.0 - d, 0.0, 1.0)
			a = a * a * 0.36
			img.set_pixel(x, y, Color(0.05, 0.07, 0.07, a))
	var mat := StandardMaterial3D.new()
	mat.albedo_texture = ImageTexture.create_from_image(img)
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	return mat


func _make_ao_strip_mat() -> StandardMaterial3D:
	var img := Image.create(4, 32, false, Image.FORMAT_RGBA8)
	for y in range(32):
		var t := float(y) / 31.0 # 0 at wall edge -> 1 inward
		var a := pow(1.0 - t, 2.1) * 0.24
		for x in range(4):
			img.set_pixel(x, y, Color(0.07, 0.06, 0.05, a))
	var mat := StandardMaterial3D.new()
	mat.albedo_texture = ImageTexture.create_from_image(img)
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	return mat


func _add_ao_strip(pos: Vector3, size_xz: Vector2, yaw: float, visual_parent: Node3D) -> void:
	var mi := MeshInstance3D.new()
	var pm := PlaneMesh.new()
	pm.size = size_xz
	mi.mesh = pm
	mi.material_override = _ao_strip_mat
	mi.position = pos
	mi.rotation.y = yaw
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	visual_parent.add_child(mi)


func _make_additive_halo_mat(tint: Color) -> StandardMaterial3D:
	var img := Image.create(64, 64, false, Image.FORMAT_RGBA8)
	for y in range(64):
		for x in range(64):
			var dx := (float(x) + 0.5) / 32.0 - 1.0
			var dy := (float(y) + 0.5) / 32.0 - 1.0
			var d := sqrt(dx * dx + dy * dy)
			var a := pow(clampf(1.0 - d, 0.0, 1.0), 2.2) * tint.a
			img.set_pixel(x, y, Color(tint.r, tint.g, tint.b, a))
	var mat := StandardMaterial3D.new()
	mat.albedo_texture = ImageTexture.create_from_image(img)
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	return mat


func _make_additive_halo_billboard(size: float, tint: Color) -> MeshInstance3D:
	var mat := _make_additive_halo_mat(tint)
	mat.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	var mi := MeshInstance3D.new()
	var qm := QuadMesh.new()
	qm.size = Vector2(size, size)
	mi.mesh = qm
	mi.material_override = mat
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return mi


func _make_light_shaft_mat(tint: Color) -> StandardMaterial3D:
	var img := Image.create(64, 64, false, Image.FORMAT_RGBA8)
	for y in range(64):
		var vy := float(y) / 63.0 # 0 at top/window -> 1 toward floor
		var fade_v := sin(clampf(vy, 0.0, 1.0) * PI) * pow(1.0 - vy * 0.55, 1.2)
		for x in range(64):
			var vx := absf(float(x) / 31.5 - 1.0)
			var fade_h := pow(clampf(1.0 - vx, 0.0, 1.0), 1.6)
			var a := fade_v * fade_h * tint.a
			img.set_pixel(x, y, Color(tint.r, tint.g, tint.b, a))
	var mat := StandardMaterial3D.new()
	mat.albedo_texture = ImageTexture.create_from_image(img)
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	return mat


func _add_contact_shadow_at(pos: Vector3, size_xz: Vector2, visual_parent: Node3D = self) -> void:
	var mi := MeshInstance3D.new()
	var pm := PlaneMesh.new()
	pm.size = size_xz
	mi.mesh = pm
	mi.material_override = _contact_shadow_mat
	mi.position = pos
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	visual_parent.add_child(mi)


func _make_plaster_normal_texture() -> ImageTexture:
	var sz := 64
	var heights := PackedFloat32Array()
	heights.resize(sz * sz)
	for y in range(sz):
		for x in range(sz):
			heights[y * sz + x] = _hash2(x, y) * 0.65 + sin(float(x) * 0.35 + float(y) * 0.25) * 0.18
	return _heights_to_normal_tex(heights, sz, 1.2)


func _make_wood_normal_texture() -> ImageTexture:
	var sz := 64
	var heights := PackedFloat32Array()
	heights.resize(sz * sz)
	for y in range(sz):
		var plank := y / 16
		var is_seam := (y % 16 == 0)
		for x in range(sz):
			var h := 0.15 if is_seam else (0.55 + sin(float(x) * 0.22 + float(y) * 0.6 + float(plank) * 2.0) * 0.18 + _hash2(x, y) * 0.08)
			heights[y * sz + x] = h
	return _heights_to_normal_tex(heights, sz, 1.5)


func _make_stone_normal_texture() -> ImageTexture:
	var sz := 64
	var heights := PackedFloat32Array()
	heights.resize(sz * sz)
	for y in range(sz):
		for x in range(sz):
			var groove := (x < 2 or y < 2 or (x >= 31 and x <= 32) or (y >= 31 and y <= 32))
			var h := 0.18 if groove else (0.62 + _hash2(x, y) * 0.22)
			heights[y * sz + x] = h
	return _heights_to_normal_tex(heights, sz, 1.4)


func _heights_to_normal_tex(heights: PackedFloat32Array, sz: int, strength: float) -> ImageTexture:
	var img := Image.create(sz, sz, false, Image.FORMAT_RGBA8)
	for y in range(sz):
		var ym := (y - 1 + sz) % sz
		var yp := (y + 1) % sz
		for x in range(sz):
			var xm := (x - 1 + sz) % sz
			var xp := (x + 1) % sz
			var dx := (heights[y * sz + xp] - heights[y * sz + xm]) * strength
			var dy := (heights[yp * sz + x] - heights[ym * sz + x]) * strength
			var n := Vector3(-dx, -dy, 1.0).normalized()
			img.set_pixel(x, y, Color(n.x * 0.5 + 0.5, n.y * 0.5 + 0.5, n.z * 0.5 + 0.5, 1.0))
	return ImageTexture.create_from_image(img)


func _make_brushed_metal_texture() -> ImageTexture:
	var img := Image.create(64, 64, false, Image.FORMAT_RGBA8)
	for y in range(64):
		var band := sin(float(y) * 0.35) * 0.025
		for x in range(64):
			var v := clampf(0.95 + band + (_hash2(x, y / 4) - 0.5) * 0.07, 0.84, 1.0)
			img.set_pixel(x, y, Color(v, v, v, 1.0))
	return ImageTexture.create_from_image(img)


func _make_meadow_texture() -> ImageTexture:
	var img := Image.create(64, 64, false, Image.FORMAT_RGBA8)
	var c1 := Color(0.32, 0.64, 0.30)
	var c2 := Color(0.40, 0.70, 0.34)
	for y in range(64):
		for x in range(64):
			var n := _hash2(x, y) * 0.6 + (sin(float(x) * 0.25) * cos(float(y) * 0.25) * 0.2 + 0.2)
			img.set_pixel(x, y, c1.lerp(c2, clampf(n, 0.0, 1.0)))
	return ImageTexture.create_from_image(img)


func _make_terrazzo_texture(c1: Color, c2: Color, grout: Color) -> ImageTexture:
	var img := Image.create(128, 128, false, Image.FORMAT_RGBA8)
	var speck_a := Color(0.60, 0.52, 0.42)
	var speck_b := Color(0.95, 0.91, 0.84)
	var speck_teal := Color(0.42, 0.58, 0.54)
	for y in range(128):
		for x in range(128):
			if x < 3 or y < 3 or (x >= 63 and x < 66) or (y >= 63 and y < 66):
				img.set_pixel(x, y, grout)
			else:
				var quad := ((x / 64) + (y / 64)) % 2
				var base := c1 if quad == 0 else c2
				var h := _hash2(x, y)
				if h > 0.945:
					img.set_pixel(x, y, speck_a)
				elif h > 0.905:
					img.set_pixel(x, y, speck_b)
				elif h > 0.885:
					img.set_pixel(x, y, speck_teal)
				else:
					var jitter := (h - 0.5) * 0.032
					img.set_pixel(x, y, Color(
						clampf(base.r + jitter, 0.0, 1.0),
						clampf(base.g + jitter, 0.0, 1.0),
						clampf(base.b + jitter, 0.0, 1.0),
						1.0
					))
	return ImageTexture.create_from_image(img)


func _make_paving_texture(c1: Color, c2: Color, grout: Color) -> ImageTexture:
	var img := Image.create(128, 128, false, Image.FORMAT_RGBA8)
	for y in range(128):
		var row := y / 32
		var x_off := 32 if row % 2 == 1 else 0
		for x in range(128):
			var rx := (x + x_off) % 64
			var ry := y % 32
			if rx < 3 or ry < 3:
				img.set_pixel(x, y, grout)
			else:
				var brick := ((x + x_off) / 64 + row) % 2
				var base := c1 if brick == 0 else c2
				var bevel := 0.03 if (rx == 3 or ry == 3) else (-0.025 if (rx == 63 or ry == 31) else 0.0)
				var grain := (_hash2(x, y) - 0.5) * 0.045 + bevel
				img.set_pixel(x, y, Color(
					clampf(base.r + grain, 0.0, 1.0),
					clampf(base.g + grain, 0.0, 1.0),
					clampf(base.b + grain, 0.0, 1.0),
					1.0
				))
	return ImageTexture.create_from_image(img)


func _make_pitch_textures() -> Dictionary:
	var w := 256
	var h := 160
	var albedo_img := Image.create(w, h, false, Image.FORMAT_RGBA8)
	var rough_img := Image.create(w, h, false, Image.FORMAT_RGBA8)
	var g1 := Color(0.12, 0.46, 0.20)
	var g2 := Color(0.17, 0.54, 0.25)
	var line_col := Color(0.98, 0.99, 0.97)
	var cx := float(w) * 0.5
	var cy := float(h) * 0.5

	for y in range(h):
		for x in range(w):
			var stripe := (x / 20) % 2
			var col := g1 if stripe == 0 else g2
			var blade := (_hash2(x, y) - 0.5) * 0.045
			col = Color(clampf(col.r + blade, 0.0, 1.0), clampf(col.g + blade, 0.0, 1.0), clampf(col.b + blade, 0.0, 1.0), 1.0)

			var on_line := false
			if (x >= 8 and x <= w - 9 and (absi(y - 8) <= 1 or absi(y - (h - 9)) <= 1)):
				on_line = true
			if (y >= 8 and y <= h - 9 and (absi(x - 8) <= 1 or absi(x - (w - 9)) <= 1)):
				on_line = true
			if y >= 8 and y <= h - 9 and absi(x - int(cx)) <= 1:
				on_line = true
			var dist_c := sqrt(pow(float(x) - cx, 2.0) + pow(float(y) - cy, 2.0))
			if absf(dist_c - 24.0) <= 1.4 or dist_c <= 3.0:
				on_line = true
			if (y >= 34 and y <= h - 35):
				if absi(x - 42) <= 1 or absi(x - (w - 43)) <= 1:
					on_line = true
			if (x >= 8 and x <= 42) or (x >= w - 43 and x <= w - 9):
				if absi(y - 34) <= 1 or absi(y - (h - 35)) <= 1:
					on_line = true
			if (y >= 54 and y <= h - 55):
				if absi(x - 22) <= 1 or absi(x - (w - 23)) <= 1:
					on_line = true
			if (x >= 8 and x <= 22) or (x >= w - 23 and x <= w - 9):
				if absi(y - 54) <= 1 or absi(y - (h - 55)) <= 1:
					on_line = true

			albedo_img.set_pixel(x, y, line_col if on_line else col)
			# Glossy painted lines (0.28 rough) vs matte mowed turf (0.84 rough)
			var r_val := 0.28 if on_line else 0.84
			rough_img.set_pixel(x, y, Color(r_val, r_val, r_val, 1.0))

	return {
		"albedo": ImageTexture.create_from_image(albedo_img),
		"roughness": ImageTexture.create_from_image(rough_img),
	}


func _make_wood_texture(c1: Color, c2: Color) -> ImageTexture:
	var img := Image.create(128, 128, false, Image.FORMAT_RGBA8)
	for y in range(128):
		var plank := y / 32
		var base := c1 if plank % 2 == 0 else c2
		var plank_shift := (float(plank % 3) - 1.0) * 0.022
		for x in range(128):
			var seam := (y % 32 == 0) or (y % 32 == 1) or ((x + plank * 47) % 128 == 0)
			if seam:
				img.set_pixel(x, y, base.darkened(0.24))
			else:
				var wave := sin(float(x) * 0.14 + float(plank) * 2.1 + sin(float(y) * 0.35) * 0.8) * 0.032
				var fine := (_hash2(x, y / 2) - 0.5) * 0.022
				var d := wave + fine + plank_shift
				img.set_pixel(x, y, Color(
					clampf(base.r + d, 0.0, 1.0),
					clampf(base.g + d * 0.9, 0.0, 1.0),
					clampf(base.b + d * 0.75, 0.0, 1.0),
					1.0
				))
	return ImageTexture.create_from_image(img)


func _make_rug_texture(primary: Color, border: Color, inner: Color) -> ImageTexture:
	var img := Image.create(128, 128, false, Image.FORMAT_RGBA8)
	for y in range(128):
		for x in range(128):
			var edge := mini(mini(x, 127 - x), mini(y, 127 - y))
			var thread := (((x + y) % 4 == 0) or ((x - y + 128) % 6 == 0))
			var col: Color
			if edge < 6:
				col = primary
			elif edge < 12:
				col = border
			elif edge < 17:
				col = primary
			else:
				var weave := ((x / 3) + (y / 3)) % 2
				col = inner if weave == 0 else primary.lightened(0.05)
			if thread:
				col = col.lightened(0.045)
			img.set_pixel(x, y, col)
	return ImageTexture.create_from_image(img)


func _glass_mat() -> StandardMaterial3D:
	var g := StandardMaterial3D.new()
	g.albedo_color = Color(0.80, 0.94, 1.0, 0.24)
	g.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	g.roughness = 0.06
	g.metallic = 0.20
	g.metallic_specular = 0.85
	g.rim_enabled = true
	g.rim = 0.42
	g.rim_tint = 0.75
	g.emission_enabled = true
	g.emission = Color(0.74, 0.90, 1.0)
	g.emission_energy_multiplier = 0.22
	return g


func _hash2(x: int, y: int) -> float:
	var n := (x * 374761393 + y * 668265263) ^ ((x * 1274126177) >> 3)
	n = (n ^ (n >> 13)) * 1274126177
	return float((n ^ (n >> 16)) & 0xFFFF) / 65535.0


func _add_solid_box(center: Vector3, size: Vector3, mat: Material, visual_parent: Node3D = self, cast_shadows: bool = true) -> void:
	var mesh := _box(size, mat)
	mesh.position = center
	if not cast_shadows:
		mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	visual_parent.add_child(mesh)
	_add_collider_only(center, size)


func _add_collider_only(center: Vector3, size: Vector3) -> void:
	var sb := StaticBody3D.new()
	sb.position = center
	var cs := CollisionShape3D.new()
	var bs := BoxShape3D.new()
	bs.size = size
	cs.shape = bs
	sb.add_child(cs)
	add_child(sb)


func _mat(color: Color, rough: float) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = rough
	return m


func _box(size: Vector3, mat: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var b := BoxMesh.new()
	b.size = size
	mi.mesh = b
	mi.material_override = mat
	return mi


func _cyl(radius: float, height: float, mat: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var c := CylinderMesh.new()
	c.top_radius = radius
	c.bottom_radius = radius
	c.height = height
	c.radial_segments = 14
	mi.mesh = c
	mi.material_override = mat
	return mi


func _sphere(radius: float, mat: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var s := SphereMesh.new()
	s.radius = radius
	s.height = radius * 2.0
	s.radial_segments = 14
	s.rings = 10
	mi.mesh = s
	mi.material_override = mat
	return mi
