extends Node3D
class_name GoldenClassroomBuilder

## Procedural Golden-School Wing & Full Walkable Classroom Builder (zero external assets).
## Builds:
## - Grand Mediterranean school facade & wide double-leaf swinging entrance
## - Sunlit East-West corridor spanning ALL student subjects (no cap)
## - One distinctly colored swinging door + Arabic Cairo Label3D per subject
## - Full walkable classrooms behind every door, built lazily for performance and sharing
##   cached meshes/materials, complete with floor/walls/open beams, big subject board (سبورة),
##   rows of student desks+chairs with collision, teacher desk+chair+NPC, sunlit windows with
##   optional quality-gated light shafts, warm interior lights, and subject-themed 3D/wall decor
##   (science, math, arabic, english, social/history/geography, kg, default).

const TEAL := Color(0.06, 0.39, 0.34)
const TEAL_DARK := Color(0.035, 0.24, 0.22)
const GOLD := Color(0.95, 0.70, 0.06)
const CREAM := Color(0.87, 0.77, 0.60)
const CREAM_TRIM := Color(0.93, 0.87, 0.75)
const CREAM_INNER := Color(0.90, 0.85, 0.76)
const SAND := Color(0.76, 0.63, 0.45)
const TERRA := Color(0.78, 0.36, 0.22)
const WOOD := Color(0.58, 0.38, 0.21)
const WOOD_LIGHT := Color(0.78, 0.61, 0.40)
const WOOD_DARK := Color(0.36, 0.23, 0.13)
const CHALKBOARD := Color(0.07, 0.26, 0.21)
const METAL_DARK := Color(0.18, 0.22, 0.26)

const FACADE_Z := -5.6
const CORRIDOR_NORTH_Z := -12.4
const ROOM_DEPTH := 9.2
const ROOM_NORTH_Z := CORRIDOR_NORTH_Z - ROOM_DEPTH # -21.6
const ROOM_WIDTH := 9.6
const ROOM_PITCH := 10.0
const ROOM_HEIGHT := 4.8
const DOOR_WIDTH := 2.3
const DOOR_HEIGHT := 3.00
const ENTRANCE_WIDTH := 3.8
const ENTRANCE_HEIGHT := 3.35

const DOOR_PALETTE: Array[Color] = [
	Color(0.07, 0.50, 0.44), # Emerald teal
	Color(0.16, 0.44, 0.82), # Royal sapphire
	Color(0.85, 0.36, 0.24), # Warm coral
	Color(0.50, 0.30, 0.76), # Amethyst violet
	Color(0.82, 0.55, 0.10), # Amber ochre
	Color(0.76, 0.22, 0.42), # Berry crimson
	Color(0.08, 0.58, 0.72), # Lagoon cyan
	Color(0.22, 0.56, 0.28), # Pine green
	Color(0.86, 0.44, 0.14), # Burnt tangerine
	Color(0.28, 0.34, 0.78), # Deep indigo
	Color(0.64, 0.26, 0.62), # Plum magenta
	Color(0.14, 0.62, 0.52), # Seafoam jade
]

const TEACHER_PROFILES := [
	["أستاذ طارق", "male"],
	["أستاذة نور", "female"],
	["أستاذ عمر", "male"],
	["أستاذة هدى", "female"],
	["أستاذ زياد", "male"],
	["أستاذة ليلى", "female"],
	["أستاذ حسام", "male"],
	["أستاذة ريم", "female"],
	["أستاذ وليد", "male"],
	["أستاذة دينا", "female"],
]

signal door_opened_sfx

var classrooms: Array[Dictionary] = []
var teachers: Array[TeacherNPC] = []

var _font: Font
var _bold: Font
var _wing_root: Node3D
var _entrance_hinge_l: Node3D
var _entrance_hinge_r: Node3D
var _entrance_open: float = 0.0
var _entrance_was_open: bool = false

# Shared procedural resources (reused across all classrooms)
var _box_cache: Dictionary = {}
var _cyl_cache: Dictionary = {}
var _sph_cache: Dictionary = {}
var _mat_cache: Dictionary = {}
var _wood_tex: ImageTexture
var _plaster_tex: ImageTexture
var _floor_tex: ImageTexture
var _sunbeam_mat: StandardMaterial3D
var _sunbeam_nodes: Array[Node3D] = []
var _corridor_lights: Array[OmniLight3D] = []
var _quality: int = 1
var _cull_timer: float = 0.0


func setup(font: Font, bold_font: Font) -> void:
	_font = font
	_bold = bold_font
	_init_procedural_textures()


func build_wing(subjects: Array) -> void:
	_clear_wing()

	var clean_subjects: Array = []
	if subjects.is_empty():
		clean_subjects = [
			{ "id": "default-sci", "name": "العلوم", "color": "#0F766E", "icon": "flask", "subjectType": "science", "gradeLevel": "" },
			{ "id": "default-math", "name": "الرياضيات", "color": "#2563EB", "icon": "calculator", "subjectType": "math", "gradeLevel": "" },
		]
	else:
		clean_subjects = subjects

	_wing_root = Node3D.new()
	_wing_root.name = "GoldenSchoolWing"
	add_child(_wing_root)

	var count := clean_subjects.size()
	var first_cx := _classroom_center_x(0, count)
	var last_cx := _classroom_center_x(count - 1, count)
	var wing_left := minf(-15.2, first_cx - ROOM_PITCH * 0.5 - 1.2)
	var wing_right := maxf(15.2, last_cx + ROOM_PITCH * 0.5 + 1.2)
	var wing_width := wing_right - wing_left
	var wing_mid_x := (wing_left + wing_right) * 0.5

	_build_facade(wing_left, wing_right, wing_mid_x, wing_width)
	_build_corridor(wing_left, wing_right, wing_mid_x, wing_width, count)

	var used_colors: Array[Color] = []
	for i in range(count):
		var s: Dictionary = clean_subjects[i] if typeof(clean_subjects[i]) == TYPE_DICTIONARY else {}
		var subj_id := str(s.get("id", "subj-%d" % i))
		var subj_name := str(s.get("name", "فصل %d" % (i + 1))).strip_edges()
		if subj_name == "":
			subj_name = "فصل %d" % (i + 1)
		var theme := _classify_subject_theme(s, subj_name)
		var door_col := _pick_distinct_door_color(str(s.get("color", "")), i, used_colors)
		used_colors.append(door_col)

		var cx := _classroom_center_x(i, count)
		var door_data := _build_classroom_doorway(cx, i, subj_name, door_col)

		var room_root := Node3D.new()
		room_root.name = "Classroom_%d" % i
		_wing_root.add_child(room_root)

		var entry := {
			"index": i,
			"id": subj_id,
			"name": subj_name,
			"theme": theme,
			"color": door_col,
			"cx": cx,
			"built": false,
			"room_root": room_root,
			"interior_root": null,
			"light": null,
			"light_board": null,
			"teacher": null,
			"door_hinge": door_data["hinge"],
			"door_open": 0.0,
			"door_was_open": false,
		}
		classrooms.append(entry)

	# Build first 2 classrooms near center immediately; remaining classrooms build lazily on approach.
	var order: Array[int] = []
	for i in range(count):
		order.append(i)
	order.sort_custom(func(a: int, b: int) -> bool:
		return absf(float(classrooms[a]["cx"])) < absf(float(classrooms[b]["cx"]))
	)
	var eager_count := mini(2, order.size())
	for k in range(eager_count):
		ensure_classroom_built(order[k])

	apply_quality(_quality)


func ensure_classroom_built(idx: int) -> void:
	if idx < 0 or idx >= classrooms.size():
		return
	var entry: Dictionary = classrooms[idx]
	if bool(entry["built"]):
		return
	entry["built"] = true
	_populate_classroom(entry)
	apply_quality(_quality)


func get_built_classroom_count() -> int:
	var n := 0
	for c in classrooms:
		if bool(c["built"]):
			n += 1
	return n


func find_classroom_by_subject_id(subject_id: String) -> int:
	var needle := subject_id.strip_edges()
	if needle == "":
		return -1
	for i in range(classrooms.size()):
		if str(classrooms[i]["id"]).strip_edges() == needle:
			return i
	return -1


func find_classroom_for_subject(subject_name: String, subject_id: String = "") -> int:
	if classrooms.is_empty():
		return -1
	var by_id := find_classroom_by_subject_id(subject_id)
	if by_id >= 0:
		return by_id
	var needle := subject_name.strip_edges().to_lower()
	if needle != "":
		for i in range(classrooms.size()):
			var cname := str(classrooms[i]["name"]).strip_edges().to_lower()
			if cname == needle or cname.find(needle) != -1 or needle.find(cname) != -1:
				return i
	# Default to classroom nearest x=0
	var best := 0
	var best_x := 9999.0
	for i in range(classrooms.size()):
		var ax := absf(float(classrooms[i]["cx"]))
		if ax < best_x:
			best_x = ax
			best = i
	return best


func get_classroom_index_at(pos: Vector3) -> int:
	if pos.z > CORRIDOR_NORTH_Z + 0.25 or pos.z < ROOM_NORTH_Z - 0.5:
		return -1
	for i in range(classrooms.size()):
		var cx := float(classrooms[i]["cx"])
		if absf(pos.x - cx) <= ROOM_WIDTH * 0.5 + 0.1:
			return i
	return -1


func get_classroom_name(idx: int) -> String:
	if idx >= 0 and idx < classrooms.size():
		return str(classrooms[idx]["name"])
	return ""


func get_classroom_subject_id(idx: int) -> String:
	if idx >= 0 and idx < classrooms.size():
		return str(classrooms[idx]["id"])
	return ""


func get_classroom_info(idx: int) -> Dictionary:
	if idx >= 0 and idx < classrooms.size():
		return classrooms[idx]
	return {}


func get_classroom_aim_anchor(idx: int) -> Dictionary:
	var safe_idx := clampi(idx, 0, maxi(0, classrooms.size() - 1))
	var cx := float(classrooms[safe_idx]["cx"]) if not classrooms.is_empty() else 0.0
	var board_z := ROOM_NORTH_Z + 0.22 # -20.58
	var target_z := ROOM_NORTH_Z + 1.95 # -18.85
	return {
		"classroom_index": safe_idx,
		"center_x": cx,
		"side_sign": 1.0,
		"board_center": Vector3(cx, 2.45, board_z),
		"target_center": Vector3(cx + 0.42, 2.38, target_z),
		"teacher_pos": Vector3(cx - 2.35, 0.0, ROOM_NORTH_Z + 2.8),
		"student_stand": Vector3(cx - 1.15, 0.05, ROOM_NORTH_Z + 5.75), # -15.05
		"student_stand_portrait": Vector3(cx - 0.15, 0.05, ROOM_NORTH_Z + 5.45), # -15.35
		"cam_z": CORRIDOR_NORTH_Z - 0.35, # -12.15 (inside classroom, down clear center aisle)
		"cam_z_portrait": CORRIDOR_NORTH_Z - 0.65, # -12.45
		"cam_y": 2.08,
		"cam_y_portrait": 2.32,
	}


func apply_quality(quality: int) -> void:
	_quality = quality
	var show_fx := quality > 0 # Medium or High
	for sb in _sunbeam_nodes:
		if is_instance_valid(sb):
			sb.visible = show_fx
	for cl in _corridor_lights:
		if is_instance_valid(cl):
			cl.light_energy = 1.65 if quality == 2 else (1.50 if quality == 1 else 1.60)
	for c in classrooms:
		var l: OmniLight3D = c["light"]
		if is_instance_valid(l):
			l.light_energy = 1.38 if quality == 2 else (1.28 if quality == 1 else 1.55)
		var lb: OmniLight3D = c["light_board"]
		if is_instance_valid(lb):
			lb.light_energy = 0.65 if quality == 2 else (0.55 if quality == 1 else 0.0)


func update_wing(player_pos: Vector3, delta: float, sfx_allowed: bool) -> void:
	# Main entrance double doors
	if _entrance_hinge_l and _entrance_hinge_r:
		var dx_e := player_pos.x
		var dz_e := player_pos.z - FACADE_Z
		var near_ent := (dx_e * dx_e + dz_e * dz_e) < (4.0 * 4.0)
		var target_e := 1.0 if near_ent else 0.0
		_entrance_open = move_toward(_entrance_open, target_e, delta * 2.2)
		var ang_e := _entrance_open * deg_to_rad(98.0)
		_entrance_hinge_l.rotation.y = ang_e
		_entrance_hinge_r.rotation.y = -ang_e
		if near_ent and not _entrance_was_open and sfx_allowed:
			door_opened_sfx.emit()
		_entrance_was_open = near_ent

	# Subject classroom doors + active nearby teachers
	var built_this_frame := false
	for i in range(classrooms.size()):
		var c: Dictionary = classrooms[i]
		var cx := float(c["cx"])
		var dx := player_pos.x - cx
		var dz := player_pos.z - CORRIDOR_NORTH_Z
		var dist_sq := dx * dx + dz * dz

		# Lazy build at most 1 classroom per frame as student approaches
		if not bool(c["built"]) and not built_this_frame:
			if player_pos.z < -2.5 and absf(dx) < 18.0:
				ensure_classroom_built(i)
				built_this_frame = true

		# Door swing
		var near_door := dist_sq < (3.4 * 3.4)
		var cur_open := float(c["door_open"])
		var target_open := 1.0 if near_door else 0.0
		if absf(cur_open - target_open) > 0.001:
			cur_open = move_toward(cur_open, target_open, delta * 2.4)
			c["door_open"] = cur_open
			var hinge: Node3D = c["door_hinge"]
			if is_instance_valid(hinge):
				hinge.rotation.y = -cur_open * deg_to_rad(104.0)
		if near_door and not bool(c["door_was_open"]) and sfx_allowed:
			door_opened_sfx.emit()
		c["door_was_open"] = near_door

		# Animate teacher only if room is built and visible
		var t: TeacherNPC = c["teacher"]
		if is_instance_valid(t):
			var iroot: Node3D = c["interior_root"]
			if is_instance_valid(iroot) and iroot.visible:
				t.update_npc(player_pos, delta)

	# Periodic distance culling & light management (every 0.2s, zero allocations)
	_cull_timer += delta
	if _cull_timer >= 0.2:
		_cull_timer = 0.0
		_update_visibility_and_lights(player_pos)


func _update_visibility_and_lights(player_pos: Vector3) -> void:
	var far_in_courtyard := player_pos.z > FACADE_Z + 5.5
	var in_courtyard := player_pos.z > FACADE_Z + 1.5
	for cl in _corridor_lights:
		if is_instance_valid(cl):
			var dist_cx := absf(player_pos.x - cl.position.x)
			cl.visible = (not far_in_courtyard) and dist_cx < 22.0
	for c in classrooms:
		if not bool(c["built"]):
			continue
		var cx := float(c["cx"])
		var dist_x := absf(player_pos.x - cx)
		var show_room := (not in_courtyard and dist_x < 24.0) or (in_courtyard and dist_x < 14.0)
		var iroot: Node3D = c["interior_root"]
		if is_instance_valid(iroot):
			iroot.visible = show_room
		var light_on := show_room and (not in_courtyard) and dist_x < 15.5
		var light: OmniLight3D = c["light"]
		if is_instance_valid(light):
			light.visible = light_on
		var light_b: OmniLight3D = c["light_board"]
		if is_instance_valid(light_b):
			light_b.visible = light_on and _quality > 0


func set_room_lights_forced(idx: int, forced: bool) -> void:
	if idx < 0 or idx >= classrooms.size():
		return
	var c: Dictionary = classrooms[idx]
	var iroot: Node3D = c["interior_root"]
	if is_instance_valid(iroot) and forced:
		iroot.visible = true
	var light: OmniLight3D = c["light"]
	if is_instance_valid(light) and forced:
		light.visible = true
	var light_b: OmniLight3D = c["light_board"]
	if is_instance_valid(light_b) and forced:
		light_b.visible = _quality > 0


func find_nearest_teacher(player_pos: Vector3, max_dist: float) -> TeacherNPC:
	var info := find_nearest_teacher_info(player_pos, max_dist)
	return info.get("teacher", null)


func find_nearest_teacher_info(player_pos: Vector3, max_dist: float) -> Dictionary:
	var best: Dictionary = {}
	var best_d := max_dist
	for i in range(classrooms.size()):
		var c: Dictionary = classrooms[i]
		var t: TeacherNPC = c["teacher"]
		if not is_instance_valid(t):
			continue
		var d := Vector2(t.global_position.x - player_pos.x, t.global_position.z - player_pos.z).length()
		if d < best_d:
			best_d = d
			best = {
				"teacher": t,
				"room_idx": i,
				"subject_id": str(c["id"]),
				"subject_name": str(c["name"]),
			}
	return best


func _clear_wing() -> void:
	if is_instance_valid(_wing_root):
		_wing_root.queue_free()
	_wing_root = null
	classrooms.clear()
	teachers.clear()
	_sunbeam_nodes.clear()
	_corridor_lights.clear()
	_entrance_hinge_l = null
	_entrance_hinge_r = null
	_entrance_open = 0.0
	_entrance_was_open = false


func _classroom_center_x(idx: int, total: int) -> float:
	return (float(idx) - float(total - 1) * 0.5) * ROOM_PITCH


# ------------------------------------------------------------------ facade & corridor

func _build_facade(wing_left: float, wing_right: float, wing_mid_x: float, wing_width: float) -> void:
	var half_ent := ENTRANCE_WIDTH * 0.5
	var wall_mat := _mat(CREAM, 0.84, 0.0, 0.0, _plaster_tex)
	var pilaster_mat := _mat(CREAM_TRIM, 0.78, 0.0, 0.0, _plaster_tex)
	var trim_mat := _mat(TEAL, 0.56, 0.0, 0.08)
	var teal_dark_mat := _mat(TEAL_DARK, 0.52, 0.0, 0.10)
	var terra_mat := _mat(TERRA, 0.72)
	var terra_dark := _mat(TERRA.darkened(0.16), 0.78)
	var gold_mat := _mat(GOLD, 0.34, 0.22, 0.45)
	var wood_dark := _mat(WOOD_DARK, 0.62)
	var glass_mat := _mat(Color(0.24, 0.54, 0.74), 0.14, 0.58, 0.24)
	var warm_glow_mat := _mat(Color(0.98, 0.86, 0.58), 0.20, 0.55)
	var lamp_mat := _mat(Color(1.0, 0.90, 0.56), 0.18, 2.2)

	# Front facade left and right of wide central entrance
	var left_w := maxf(2.0, -half_ent - wing_left)
	var left_cx := wing_left + left_w * 0.5
	_add_box(_wing_root, Vector3(left_cx, 3.4, FACADE_Z), Vector3(left_w, 6.8, 0.65), wall_mat)
	_add_collider(_wing_root, Vector3(left_cx, 3.4, FACADE_Z), Vector3(left_w, 6.8, 0.72))

	var right_w := maxf(2.0, wing_right - half_ent)
	var right_cx := half_ent + right_w * 0.5
	_add_box(_wing_root, Vector3(right_cx, 3.4, FACADE_Z), Vector3(right_w, 6.8, 0.65), wall_mat)
	_add_collider(_wing_root, Vector3(right_cx, 3.4, FACADE_Z), Vector3(right_w, 6.8, 0.72))

	# Lintel above main entrance
	var lintel_h := 6.8 - ENTRANCE_HEIGHT
	_add_box(_wing_root, Vector3(0.0, ENTRANCE_HEIGHT + lintel_h * 0.5, FACADE_Z), Vector3(ENTRANCE_WIDTH, lintel_h, 0.65), wall_mat)
	_add_collider(_wing_root, Vector3(0.0, ENTRANCE_HEIGHT + lintel_h * 0.5, FACADE_Z), Vector3(ENTRANCE_WIDTH, lintel_h, 0.72))

	# Rich teal plinth bands + terracotta mid-story stringcourse belt + top frieze band
	_add_box(_wing_root, Vector3(left_cx, 0.42, FACADE_Z + 0.06), Vector3(left_w + 0.1, 0.84, 0.78), trim_mat)
	_add_box(_wing_root, Vector3(right_cx, 0.42, FACADE_Z + 0.06), Vector3(right_w + 0.1, 0.84, 0.78), trim_mat)
	_add_box(_wing_root, Vector3(left_cx, 0.88, FACADE_Z + 0.09), Vector3(left_w + 0.1, 0.12, 0.82), gold_mat)
	_add_box(_wing_root, Vector3(right_cx, 0.88, FACADE_Z + 0.09), Vector3(right_w + 0.1, 0.12, 0.82), gold_mat)
	_add_box(_wing_root, Vector3(left_cx, 2.08, FACADE_Z + 0.06), Vector3(left_w + 0.06, 0.16, 0.78), terra_mat)
	_add_box(_wing_root, Vector3(right_cx, 2.08, FACADE_Z + 0.06), Vector3(right_w + 0.06, 0.16, 0.78), terra_mat)
	_add_box(_wing_root, Vector3(wing_mid_x, 6.50, FACADE_Z + 0.07), Vector3(wing_width + 0.2, 0.28, 0.80), teal_dark_mat)

	# Cornice & terracotta eaves across entire wing
	_add_box(_wing_root, Vector3(wing_mid_x, 6.95, FACADE_Z + 0.08), Vector3(wing_width + 0.6, 0.46, 1.15), terra_mat)
	_add_box(_wing_root, Vector3(wing_mid_x, 7.42, FACADE_Z - 1.1), Vector3(wing_width + 1.2, 0.52, 3.4), terra_dark)

	# Grand school name plaque (both title and subtitle inside crisp dark emerald plaque with gold border)
	_add_box(_wing_root, Vector3(0.0, 5.42, FACADE_Z + 0.40), Vector3(8.5, 1.78, 0.20), teal_dark_mat)
	_add_box(_wing_root, Vector3(0.0, 5.42, FACADE_Z + 0.36), Vector3(8.78, 2.00, 0.12), gold_mat)
	_add_label3d(_wing_root, "مدرسة رفيق", Vector3(0.0, 5.76, FACADE_Z + 0.54), 90, Color(1.0, 0.96, 0.72), 0.0074, false)
	_add_label3d(_wing_root, "جناح الفصول الذهبية", Vector3(0.0, 4.94, FACADE_Z + 0.54), 48, Color(1.0, 0.86, 0.30), 0.0056, false)

	# Rhythmic facade windows + architectural pilasters along left and right wings
	var wx := -4.9
	while wx > wing_left + 1.6:
		_build_facade_window(wx, teal_dark_mat, glass_mat, warm_glow_mat, pilaster_mat, terra_mat)
		_add_box(_wing_root, Vector3(wx + 1.85, 3.65, FACADE_Z + 0.36), Vector3(0.36, 5.55, 0.18), pilaster_mat)
		wx -= 3.7
	wx = 4.9
	while wx < wing_right - 1.6:
		_build_facade_window(wx, teal_dark_mat, glass_mat, warm_glow_mat, pilaster_mat, terra_mat)
		_add_box(_wing_root, Vector3(wx - 1.85, 3.65, FACADE_Z + 0.36), Vector3(0.36, 5.55, 0.18), pilaster_mat)
		wx += 3.7

	# Entrance portico columns, terracotta awning, stone steps & glowing sconces
	var portico_aw := _add_box(_wing_root, Vector3(0.0, 3.96, FACADE_Z + 1.05), Vector3(5.6, 0.20, 2.25), terra_mat)
	portico_aw.rotation.x = deg_to_rad(11.0)
	_add_box(_wing_root, Vector3(0.0, 3.78, FACADE_Z + 2.10), Vector3(5.7, 0.15, 0.18), gold_mat)

	for cx in [-2.45, 2.45]:
		_add_cyl(_wing_root, Vector3(cx, 1.88, FACADE_Z + 1.85), 0.21, 3.76, pilaster_mat)
		_add_box(_wing_root, Vector3(cx, 3.78, FACADE_Z + 1.85), Vector3(0.60, 0.20, 0.60), gold_mat)
		_add_box(_wing_root, Vector3(cx, 0.18, FACADE_Z + 1.85), Vector3(0.60, 0.36, 0.60), trim_mat)
		_add_collider(_wing_root, Vector3(cx, 1.88, FACADE_Z + 1.85), Vector3(0.48, 3.76, 0.48))
		# Glowing entrance wall sconce
		_add_box(_wing_root, Vector3(cx * 0.92, 2.65, FACADE_Z + 0.42), Vector3(0.18, 0.32, 0.20), _mat(METAL_DARK, 0.4, 0.0, 0.4))
		var bulb := _add_sph(_wing_root, Vector3(cx * 0.92, 2.86, FACADE_Z + 0.46), 0.15, lamp_mat)
		bulb.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

	# Wide stone entrance threshold (gentle visual steps, walkable)
	_add_box(_wing_root, Vector3(0.0, 0.04, FACADE_Z + 0.95), Vector3(5.2, 0.08, 2.0), _mat(SAND.darkened(0.06), 0.82))
	_add_box(_wing_root, Vector3(0.0, 0.02, FACADE_Z + 2.05), Vector3(5.8, 0.04, 0.8), _mat(SAND.darkened(0.12), 0.85))

	# Entrance frame + double-leaf swinging doors (visual only so player/camera never snags)
	_add_box(_wing_root, Vector3(-half_ent - 0.11, ENTRANCE_HEIGHT * 0.5, FACADE_Z + 0.25), Vector3(0.22, ENTRANCE_HEIGHT, 0.42), wood_dark)
	_add_box(_wing_root, Vector3(half_ent + 0.11, ENTRANCE_HEIGHT * 0.5, FACADE_Z + 0.25), Vector3(0.22, ENTRANCE_HEIGHT, 0.42), wood_dark)
	_add_box(_wing_root, Vector3(0.0, ENTRANCE_HEIGHT + 0.11, FACADE_Z + 0.25), Vector3(ENTRANCE_WIDTH + 0.44, 0.24, 0.44), wood_dark)

	var leaf_w := half_ent - 0.06
	var leaf_mat := _mat(TEAL, 0.46, 0.0, 0.08)
	var leaf_trim := _mat(TEAL_DARK, 0.52)

	_entrance_hinge_l = Node3D.new()
	_entrance_hinge_l.position = Vector3(-half_ent + 0.04, 0.0, FACADE_Z)
	_wing_root.add_child(_entrance_hinge_l)
	_build_door_leaf_visual(_entrance_hinge_l, leaf_w, ENTRANCE_HEIGHT - 0.06, 1.0, leaf_mat, leaf_trim, glass_mat, gold_mat)

	_entrance_hinge_r = Node3D.new()
	_entrance_hinge_r.position = Vector3(half_ent - 0.04, 0.0, FACADE_Z)
	_wing_root.add_child(_entrance_hinge_r)
	_build_door_leaf_visual(_entrance_hinge_r, leaf_w, ENTRANCE_HEIGHT - 0.06, -1.0, leaf_mat, leaf_trim, glass_mat, gold_mat)


func _build_facade_window(wx: float, trim_mat: Material, glass_mat: Material, warm_glow_mat: Material, cream_mat: Material, terra_mat: Material) -> void:
	# Outer decorative stone surround + deep teal window frame + tinted emissive glass + warm lower reflection
	_add_box(_wing_root, Vector3(wx, 3.68, FACADE_Z + 0.34), Vector3(2.16, 2.74, 0.12), cream_mat)
	_add_box(_wing_root, Vector3(wx, 3.68, FACADE_Z + 0.38), Vector3(1.94, 2.52, 0.14), trim_mat)
	var gl := _add_box(_wing_root, Vector3(wx, 3.80, FACADE_Z + 0.44), Vector3(1.66, 1.80, 0.06), glass_mat)
	gl.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var warm_pane := _add_box(_wing_root, Vector3(wx, 2.86, FACADE_Z + 0.44), Vector3(1.66, 0.48, 0.06), warm_glow_mat)
	warm_pane.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_add_box(_wing_root, Vector3(wx, 3.68, FACADE_Z + 0.49), Vector3(0.08, 2.26, 0.05), cream_mat)
	_add_box(_wing_root, Vector3(wx, 3.42, FACADE_Z + 0.49), Vector3(1.66, 0.08, 0.05), cream_mat)
	_add_box(_wing_root, Vector3(wx, 2.28, FACADE_Z + 0.50), Vector3(2.20, 0.18, 0.38), terra_mat)
	_add_box(_wing_root, Vector3(wx, 5.10, FACADE_Z + 0.46), Vector3(2.24, 0.16, 0.28), terra_mat)


func _build_corridor(wing_left: float, wing_right: float, wing_mid_x: float, wing_width: float, subject_count: int) -> void:
	var corr_depth := absf(CORRIDOR_NORTH_Z - FACADE_Z) # 6.8
	var corr_mid_z := (FACADE_Z + CORRIDOR_NORTH_Z) * 0.5 # -9.0
	var corr_ceil_y := 5.18

	var floor_mat := _mat(Color(0.92, 0.88, 0.79), 0.72, 0.0, 0.04, _floor_tex)
	var runner_mat := _mat(TEAL.lightened(0.08), 0.80)
	var gold_line := _mat(GOLD, 0.42, 0.25, 0.35)
	var wall_mat := _mat(CREAM_INNER, 0.84, 0.0, 0.0, _plaster_tex)
	var beam_mat := _mat(WOOD, 0.64, 0.0, 0.0, _wood_tex)
	var ceil_mat := _mat(Color(0.97, 0.95, 0.90), 0.90)
	var skylight_mat := _mat(Color(0.88, 0.96, 1.0), 0.18, 1.45)
	var lamp_mat := _mat(Color(1.0, 0.93, 0.72), 0.18, 1.85)
	var wainscot_mat := _mat(TEAL.lightened(0.16), 0.72)

	# Continuous corridor floor + collider
	var fl := _add_box(_wing_root, Vector3(wing_mid_x, -0.05, corr_mid_z), Vector3(wing_width + 0.6, 0.10, corr_depth + 0.6), floor_mat)
	fl.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_add_collider(_wing_root, Vector3(wing_mid_x, -0.30, corr_mid_z), Vector3(wing_width + 2.0, 0.60, corr_depth + 1.2))

	# Carpet/terrazzo runner band guiding student left & right down the corridor
	var runner := _add_box(_wing_root, Vector3(wing_mid_x, 0.008, corr_mid_z), Vector3(wing_width - 2.4, 0.016, 2.2), runner_mat)
	runner.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var trim_n := _add_box(_wing_root, Vector3(wing_mid_x, 0.012, corr_mid_z - 1.12), Vector3(wing_width - 2.4, 0.014, 0.08), gold_line)
	trim_n.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var trim_s := _add_box(_wing_root, Vector3(wing_mid_x, 0.012, corr_mid_z + 1.12), Vector3(wing_width - 2.4, 0.014, 0.08), gold_line)
	trim_s.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

	# High airy corridor ceiling (casts clean shadow so sun never creates sawtooth edge inside corridor) + exposed timber beams + glowing skylights + real warm OmniLight3Ds
	var ceil_slab := _add_box(_wing_root, Vector3(wing_mid_x, corr_ceil_y, corr_mid_z), Vector3(wing_width + 1.6, 0.28, corr_depth + 1.6), ceil_mat)
	ceil_slab.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_DOUBLE_SIDED

	var bx := wing_left + 2.5
	var b_idx := 0
	while bx < wing_right - 1.5:
		var beam := _add_box(_wing_root, Vector3(bx, corr_ceil_y - 0.24, corr_mid_z), Vector3(0.24, 0.30, corr_depth), beam_mat)
		beam.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		if b_idx % 2 == 0:
			var sky_panel := _add_box(_wing_root, Vector3(bx + 2.4, corr_ceil_y - 0.08, corr_mid_z), Vector3(3.0, 0.08, 2.6), skylight_mat)
			sky_panel.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		else:
			var pend := _add_cyl(_wing_root, Vector3(bx + 2.4, corr_ceil_y - 0.48, corr_mid_z), 0.28, 0.15, lamp_mat)
			pend.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		bx += 5.0
		b_idx += 1

	# Real warm-daylight corridor OmniLight3Ds (spaced along wing, distance-culled so zero dark corridor!)
	var lx := wing_left + 5.0
	while lx <= wing_right - 3.0:
		var cl := OmniLight3D.new()
		cl.position = Vector3(lx, corr_ceil_y - 0.85, corr_mid_z)
		cl.light_color = Color(1.0, 0.96, 0.88)
		cl.light_energy = 1.95
		cl.omni_range = 15.0
		cl.omni_attenuation = 0.76
		cl.shadow_enabled = false
		_wing_root.add_child(cl)
		_corridor_lights.append(cl)
		lx += 9.5

	# West & East corridor end walls with big panoramic sunlit windows
	for side_x in [wing_left, wing_right]:
		_add_box(_wing_root, Vector3(side_x, 2.65, corr_mid_z), Vector3(0.45, 5.3, corr_depth + 0.4), wall_mat)
		_add_collider(_wing_root, Vector3(side_x, 2.65, corr_mid_z), Vector3(0.6, 5.3, corr_depth + 0.6))
		var inward := 0.26 if side_x < 0.0 else -0.26
		var end_glass := _add_box(_wing_root, Vector3(side_x + inward, 2.85, corr_mid_z), Vector3(0.08, 2.8, 4.0), skylight_mat)
		end_glass.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

	# Corridor interior wayfinding sign facing the arriving student
	_add_box(_wing_root, Vector3(0.0, 4.25, FACADE_Z - 0.40), Vector3(5.2, 0.78, 0.14), _mat(TEAL_DARK, 0.5))
	var wing_title := "جناح الفصول (%d فصول)" % subject_count if subject_count != 1 else "جناح الفصول"
	_add_label3d(_wing_root, wing_title, Vector3(0.0, 4.25, FACADE_Z - 0.50), 50, Color(1.0, 0.95, 0.72), 0.0054, false, PI)

	# North corridor wall segments between classroom doorways (cut cleanly around every doorway up to corridor ceiling!)
	var wall_h := corr_ceil_y
	var wall_y := wall_h * 0.5
	var segments: Array = []
	var cursor := wing_left
	for i in range(subject_count):
		var cx := _classroom_center_x(i, subject_count)
		var gap_l := cx - DOOR_WIDTH * 0.5
		var gap_r := cx + DOOR_WIDTH * 0.5
		if gap_l > cursor + 0.05:
			segments.append([cursor, gap_l])
		# Lintel above this doorway
		var top_h := wall_h - DOOR_HEIGHT
		var lintel := _add_box(_wing_root, Vector3(cx, DOOR_HEIGHT + top_h * 0.5, CORRIDOR_NORTH_Z), Vector3(DOOR_WIDTH + 0.04, top_h, 0.42), wall_mat)
		lintel.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_add_collider(_wing_root, Vector3(cx, DOOR_HEIGHT + top_h * 0.5, CORRIDOR_NORTH_Z), Vector3(DOOR_WIDTH, top_h, 0.50))
		cursor = gap_r
	if wing_right > cursor + 0.05:
		segments.append([cursor, wing_right])

	for seg in segments:
		var sx0: float = seg[0]
		var sx1: float = seg[1]
		var sw := sx1 - sx0
		var smid := (sx0 + sx1) * 0.5
		var seg_wall := _add_box(_wing_root, Vector3(smid, wall_y, CORRIDOR_NORTH_Z), Vector3(sw, wall_h, 0.42), wall_mat)
		seg_wall.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		var seg_wain := _add_box(_wing_root, Vector3(smid, 0.55, CORRIDOR_NORTH_Z + 0.23), Vector3(sw, 1.1, 0.04), wainscot_mat)
		seg_wain.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_add_collider(_wing_root, Vector3(smid, wall_y, CORRIDOR_NORTH_Z), Vector3(sw, wall_h, 0.50))
		# Decorative corridor lockers on wide wall segments
		if sw >= 4.2:
			_build_corridor_locker(smid, CORRIDOR_NORTH_Z + 0.46)

	# Decorative potted plants flanking the main entrance inside the corridor
	for px in [-3.3, 3.3]:
		_build_potted_plant(_wing_root, Vector3(px, 0.0, FACADE_Z - 0.85), 1.05)


func _build_corridor_locker(x: float, z: float) -> void:
	var locker_mat := _mat(Color(0.20, 0.50, 0.60), 0.48, 0.0, 0.22)
	var trim_mat := _mat(Color(0.14, 0.36, 0.44), 0.52, 0.0, 0.25)
	_add_box(_wing_root, Vector3(x, 0.92, z), Vector3(1.65, 1.84, 0.44), locker_mat)
	for dx in [-0.52, 0.0, 0.52]:
		_add_box(_wing_root, Vector3(x + dx, 0.94, z + 0.23), Vector3(0.46, 1.66, 0.03), trim_mat)
	_add_collider(_wing_root, Vector3(x, 0.92, z), Vector3(1.70, 1.84, 0.50))


func _build_classroom_doorway(cx: float, idx: int, subj_name: String, door_col: Color) -> Dictionary:
	var frame_mat := _mat(WOOD_DARK, 0.58)
	var door_mat := _mat(door_col, 0.44, 0.0, 0.06)
	var trim_mat := _mat(door_col.lightened(0.22), 0.40)
	var plaque_mat := _mat(door_col.darkened(0.26), 0.38)
	var gold_mat := _mat(GOLD, 0.30, 0.24, 0.55)
	var glass_mat := _mat(Color(0.76, 0.92, 1.0), 0.14, 0.45, 0.18)

	var half_w := DOOR_WIDTH * 0.5
	# Door jambs & header (proud in Z and offset cleanly off wall edges to prevent any z-fighting)
	_add_box(_wing_root, Vector3(cx - half_w - 0.10, DOOR_HEIGHT * 0.5, CORRIDOR_NORTH_Z + 0.06), Vector3(0.18, DOOR_HEIGHT, 0.58), frame_mat)
	_add_box(_wing_root, Vector3(cx + half_w + 0.10, DOOR_HEIGHT * 0.5, CORRIDOR_NORTH_Z + 0.06), Vector3(0.18, DOOR_HEIGHT, 0.58), frame_mat)
	_add_box(_wing_root, Vector3(cx, DOOR_HEIGHT + 0.11, CORRIDOR_NORTH_Z + 0.06), Vector3(DOOR_WIDTH + 0.38, 0.22, 0.60), frame_mat)

	# Large high-contrast colored subject plaque above door at clean sightline height + crisp Cairo Bold Arabic Label3D
	_add_box(_wing_root, Vector3(cx, DOOR_HEIGHT + 0.60, CORRIDOR_NORTH_Z + 0.30), Vector3(3.55, 0.82, 0.12), plaque_mat)
	_add_box(_wing_root, Vector3(cx, DOOR_HEIGHT + 0.60, CORRIDOR_NORTH_Z + 0.25), Vector3(3.70, 0.94, 0.08), gold_mat)
	var sign_size := 62 if subj_name.length() <= 12 else (50 if subj_name.length() <= 18 else 38)
	_add_label3d(_wing_root, subj_name, Vector3(cx, DOOR_HEIGHT + 0.61, CORRIDOR_NORTH_Z + 0.42), sign_size, Color(1.0, 0.99, 0.96), 0.0056, false)

	# Room number badge beside door
	_add_box(_wing_root, Vector3(cx + half_w + 0.54, 2.20, CORRIDOR_NORTH_Z + 0.24), Vector3(0.60, 0.46, 0.06), plaque_mat)
	_add_label3d(_wing_root, "%d" % (idx + 1), Vector3(cx + half_w + 0.54, 2.20, CORRIDOR_NORTH_Z + 0.30), 46, GOLD, 0.0048, false)

	# Hinged door leaf (swings smoothly inward into classroom on approach; no collision trap)
	var hinge := Node3D.new()
	hinge.position = Vector3(cx - half_w + 0.04, 0.0, CORRIDOR_NORTH_Z - 0.02)
	_wing_root.add_child(hinge)
	_build_door_leaf_visual(hinge, DOOR_WIDTH - 0.08, DOOR_HEIGHT - 0.05, 1.0, door_mat, trim_mat, glass_mat, gold_mat)

	return { "hinge": hinge }


func _build_door_leaf_visual(
	parent: Node3D,
	w: float,
	h: float,
	dir: float,
	door_mat: Material,
	trim_mat: Material,
	glass_mat: Material,
	gold_mat: Material
) -> void:
	var half_x := w * 0.5 * dir
	# Lower panel
	_add_box(parent, Vector3(half_x, h * 0.25, 0.0), Vector3(w, h * 0.50, 0.10), door_mat)
	var inset := _add_box(parent, Vector3(half_x, h * 0.25, 0.0), Vector3(w * 0.72, h * 0.34, 0.12), trim_mat)
	inset.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	# Upper stiles + rail + sunlit window pane
	var stile_w := 0.22
	var upper_h := h * 0.50
	var upper_y := h * 0.75
	_add_box(parent, Vector3(stile_w * 0.5 * dir, upper_y, 0.0), Vector3(stile_w, upper_h, 0.10), door_mat)
	_add_box(parent, Vector3((w - stile_w * 0.5) * dir, upper_y, 0.0), Vector3(stile_w, upper_h, 0.10), door_mat)
	_add_box(parent, Vector3(half_x, h - 0.14, 0.0), Vector3(maxf(0.3, w - stile_w * 2.0), 0.28, 0.10), door_mat)
	var pane := _add_box(parent, Vector3(half_x, upper_y - 0.08, 0.0), Vector3(maxf(0.3, w - stile_w * 2.0), upper_h - 0.32, 0.05), glass_mat)
	pane.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	# Brass handles on both sides
	var hx := (w - 0.22) * dir
	for hz in [0.09, -0.09]:
		var handle := _add_sph(parent, Vector3(hx, 1.28, hz), 0.075, gold_mat)
		handle.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF


# ------------------------------------------------------------------ full classroom

func _populate_classroom(entry: Dictionary) -> void:
	var room_root: Node3D = entry["room_root"]
	var cx: float = float(entry["cx"])
	var idx: int = int(entry["index"])
	var subj_name: String = str(entry["name"])
	var theme: String = str(entry["theme"])
	var accent: Color = entry["color"]

	var mid_z := CORRIDOR_NORTH_Z - ROOM_DEPTH * 0.5 # -16.3
	var half_w := ROOM_WIDTH * 0.5 # 4.8

	# Static colliders always stay active inside room_root so walking/physics never break
	_add_collider(room_root, Vector3(cx, -0.30, mid_z), Vector3(ROOM_WIDTH + 0.6, 0.60, ROOM_DEPTH + 0.6)) # floor
	_add_collider(room_root, Vector3(cx, ROOM_HEIGHT * 0.5, ROOM_NORTH_Z), Vector3(ROOM_WIDTH + 0.4, ROOM_HEIGHT, 0.45)) # north wall
	_add_collider(room_root, Vector3(cx - half_w, ROOM_HEIGHT * 0.5, mid_z), Vector3(0.42, ROOM_HEIGHT, ROOM_DEPTH)) # west wall
	_add_collider(room_root, Vector3(cx + half_w, ROOM_HEIGHT * 0.5, mid_z), Vector3(0.42, ROOM_HEIGHT, ROOM_DEPTH)) # east wall

	# Visual interior root (can be hidden cleanly when far away)
	var iroot := Node3D.new()
	iroot.name = "Interior"
	room_root.add_child(iroot)
	entry["interior_root"] = iroot

	var floor_mat := _mat(WOOD_LIGHT, 0.68, 0.0, 0.04, _wood_tex)
	var wall_mat := _mat(CREAM_INNER, 0.86, 0.0, 0.0, _plaster_tex)
	var wainscot_mat := _mat(accent.lerp(Color.WHITE, 0.58), 0.74)
	var rail_mat := _mat(WOOD, 0.58, 0.0, 0.0, _wood_tex)
	var ceil_mat := _mat(Color(0.98, 0.97, 0.94), 0.92)
	var beam_mat := _mat(WOOD.darkened(0.08), 0.64, 0.0, 0.0, _wood_tex)
	var lamp_mat := _mat(Color(1.0, 0.94, 0.74), 0.18, 1.7)
	var metal_mat := _mat(METAL_DARK, 0.42, 0.0, 0.35)

	# Warm honey-wood floor + soft accent teaching rug near board
	var fl := _add_box(iroot, Vector3(cx, -0.04, mid_z), Vector3(ROOM_WIDTH, 0.08, ROOM_DEPTH), floor_mat)
	fl.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var rug := _add_box(iroot, Vector3(cx, 0.008, ROOM_NORTH_Z + 2.2), Vector3(4.8, 0.015, 2.2), _mat(accent.lerp(Color.WHITE, 0.45), 0.92))
	rug.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

	# North, West, East walls + subject-colored wainscot + wood chair-rail (shadow-cast off for fast bright interiors)
	var nw := _add_box(iroot, Vector3(cx, ROOM_HEIGHT * 0.5, ROOM_NORTH_Z), Vector3(ROOM_WIDTH, ROOM_HEIGHT, 0.32), wall_mat)
	nw.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var nw_w := _add_box(iroot, Vector3(cx, 0.55, ROOM_NORTH_Z + 0.18), Vector3(ROOM_WIDTH - 0.1, 1.10, 0.04), wainscot_mat)
	nw_w.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var nw_r := _add_box(iroot, Vector3(cx, 1.12, ROOM_NORTH_Z + 0.19), Vector3(ROOM_WIDTH - 0.1, 0.08, 0.06), rail_mat)
	nw_r.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

	for sx: float in [-1.0, 1.0]:
		var wx: float = cx + sx * half_w
		var in_off: float = -sx * 0.17
		var sw_b := _add_box(iroot, Vector3(wx, ROOM_HEIGHT * 0.5, mid_z), Vector3(0.32, ROOM_HEIGHT, ROOM_DEPTH), wall_mat)
		sw_b.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		var sw_w := _add_box(iroot, Vector3(wx + in_off, 0.55, mid_z), Vector3(0.04, 1.10, ROOM_DEPTH - 0.1), wainscot_mat)
		sw_w.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		var sw_r := _add_box(iroot, Vector3(wx + in_off, 1.12, mid_z), Vector3(0.06, 0.08, ROOM_DEPTH - 0.1), rail_mat)
		sw_r.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

	# Ceiling slab + exposed timber open beams + hanging warm pendant lamps
	var ceil_mesh := _add_box(iroot, Vector3(cx, ROOM_HEIGHT + 0.08, mid_z), Vector3(ROOM_WIDTH + 0.2, 0.16, ROOM_DEPTH + 0.2), ceil_mat)
	ceil_mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	for bz in [CORRIDOR_NORTH_Z - 2.0, CORRIDOR_NORTH_Z - 4.5, CORRIDOR_NORTH_Z - 7.0]:
		var beam := _add_box(iroot, Vector3(cx, ROOM_HEIGHT - 0.14, bz), Vector3(ROOM_WIDTH - 0.2, 0.24, 0.22), beam_mat)
		beam.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	for lz in [CORRIDOR_NORTH_Z - 3.2, CORRIDOR_NORTH_Z - 6.2]:
		var rod := _add_cyl(iroot, Vector3(cx, ROOM_HEIGHT - 0.35, lz), 0.03, 0.45, metal_mat)
		rod.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		var shade := _add_cyl(iroot, Vector3(cx, ROOM_HEIGHT - 0.60, lz), 0.34, 0.16, lamp_mat)
		shade.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

	# Warm primary ceiling OmniLight3D + gentle front daylight fill (balanced warm exposure, zero blown-out white walls)
	var warm := OmniLight3D.new()
	warm.position = Vector3(cx, ROOM_HEIGHT - 0.80, mid_z + 1.0)
	warm.light_color = Color(1.0, 0.94, 0.82)
	warm.light_energy = 1.28
	warm.omni_range = 13.5
	warm.omni_attenuation = 0.86
	warm.shadow_enabled = false
	room_root.add_child(warm)
	entry["light"] = warm

	var board_fill := OmniLight3D.new()
	board_fill.position = Vector3(cx, 3.45, ROOM_NORTH_Z + 2.8)
	board_fill.light_color = Color(0.92, 0.96, 1.0)
	board_fill.light_energy = 0.55
	board_fill.omni_range = 11.0
	board_fill.omni_attenuation = 0.92
	board_fill.shadow_enabled = false
	room_root.add_child(board_fill)
	entry["light_board"] = board_fill

	# Big Classroom Board (سبورة) on North wall with subject name
	_build_board(iroot, cx, subj_name, accent)

	# Two sunlit windows flanking the board + angled golden sunbeams
	_build_classroom_windows(iroot, cx)

	# Teacher desk + chair (left of board, keeping central aisle wide open)
	_build_teacher_desk(room_root, iroot, cx - 2.75, ROOM_NORTH_Z + 2.05, accent)

	# Dedicated Teacher NPC inside this classroom
	var prof: Array = TEACHER_PROFILES[idx % TEACHER_PROFILES.size()]
	var teacher := TeacherNPC.new()
	teacher.position = Vector3(cx - 2.10, 0.0, ROOM_NORTH_Z + 3.05)
	teacher.rotation.y = 0.25 # facing incoming student toward +Z
	iroot.add_child(teacher)
	teacher.build(str(prof[0]), idx, str(prof[1]), accent.darkened(0.08), GOLD, _bold)
	teacher.set_subject(str(entry["id"]), subj_name)
	teacher.set_marker_visible(true)
	teacher.set_label_fade_range(9.5, 13.5)
	entry["teacher"] = teacher
	teachers.append(teacher)

	# Student Desks + Chairs with collision (2 rows x 2 twin columns = 8 seats, wide 2.4m center aisle)
	for side_x in [-2.65, 2.65]:
		for row_z in [CORRIDOR_NORTH_Z - 4.1, CORRIDOR_NORTH_Z - 1.9]:
			_build_student_desk_pair(room_root, iroot, cx + side_x, row_z, accent)

	# Subject-themed wall posters & 3D decor on East & West walls
	_build_themed_decor(room_root, iroot, cx, mid_z, theme, accent, subj_name)


func _build_board(parent: Node3D, cx: float, subj_name: String, accent: Color) -> void:
	var bz := ROOM_NORTH_Z + 0.24
	var board_mat := _mat(CHALKBOARD, 0.56)
	var frame_mat := _mat(WOOD, 0.52, 0.0, 0.0, _wood_tex)
	var tray_mat := _mat(WOOD_DARK, 0.58)
	var accent_mat := _mat(accent, 0.45, 0.15)

	# Board surface & wood frame
	_add_box(parent, Vector3(cx, 2.38, bz), Vector3(4.55, 1.92, 0.08), board_mat)
	_add_box(parent, Vector3(cx, 3.38, bz + 0.02), Vector3(4.78, 0.12, 0.14), frame_mat)
	_add_box(parent, Vector3(cx, 1.38, bz + 0.02), Vector3(4.78, 0.12, 0.14), frame_mat)
	_add_box(parent, Vector3(cx - 2.33, 2.38, bz + 0.02), Vector3(0.12, 2.08, 0.14), frame_mat)
	_add_box(parent, Vector3(cx + 2.33, 2.38, bz + 0.02), Vector3(0.12, 2.08, 0.14), frame_mat)
	# Subject color header strip above board
	_add_box(parent, Vector3(cx, 3.55, bz + 0.01), Vector3(2.8, 0.18, 0.08), accent_mat)
	# Chalk tray + chalks + eraser
	_add_box(parent, Vector3(cx, 1.32, bz + 0.12), Vector3(4.40, 0.06, 0.18), tray_mat)
	_add_box(parent, Vector3(cx - 0.9, 1.38, bz + 0.14), Vector3(0.28, 0.07, 0.10), _mat(TERRA, 0.7))
	for ci in range(3):
		_add_box(parent, Vector3(cx + 0.5 + float(ci) * 0.24, 1.37, bz + 0.14), Vector3(0.14, 0.035, 0.035), _mat(Color(0.98, 0.98, 0.94), 0.85))

	# Crisp Cairo Bold Arabic Subject Title written on the board
	var title_px := 82 if subj_name.length() <= 14 else (64 if subj_name.length() <= 22 else 48)
	_add_label3d(parent, subj_name, Vector3(cx, 2.74, bz + 0.09), title_px, Color(0.99, 0.99, 0.96), 0.0070, false)
	_add_label3d(parent, "أهلاً بك في فصل " + subj_name, Vector3(cx, 2.08, bz + 0.09), 44, GOLD, 0.0056, false)
	_add_label3d(parent, "تحدث مع المعلم لسؤال من مادة الفصل", Vector3(cx, 1.66, bz + 0.09), 34, Color(0.86, 0.97, 0.92), 0.0048, false)


func _build_classroom_windows(parent: Node3D, cx: float) -> void:
	var wz := ROOM_NORTH_Z + 0.20
	var frame_mat := _mat(TEAL, 0.52)
	var sill_mat := _mat(WOOD_LIGHT, 0.62)
	var sky_glass := _mat(Color(0.76, 0.93, 1.0), 0.10, 1.25)
	var mullion_mat := _mat(CREAM, 0.55)

	for sx: float in [-3.55, 3.55]:
		var wx: float = cx + sx
		_add_box(parent, Vector3(wx, 2.65, wz), Vector3(1.56, 2.12, 0.10), frame_mat)
		var gl := _add_box(parent, Vector3(wx, 2.65, wz + 0.04), Vector3(1.32, 1.88, 0.06), sky_glass)
		gl.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_add_box(parent, Vector3(wx, 2.65, wz + 0.08), Vector3(0.06, 1.88, 0.04), mullion_mat)
		_add_box(parent, Vector3(wx, 2.65, wz + 0.08), Vector3(1.32, 0.06, 0.04), mullion_mat)
		_add_box(parent, Vector3(wx, 1.54, wz + 0.14), Vector3(1.72, 0.10, 0.30), sill_mat)
		# Tiny cheerful flower pot on windowsill
		_build_potted_plant(parent, Vector3(wx + (0.42 if sx < 0.0 else -0.42), 1.59, wz + 0.16), 0.34)

		# Soft angled golden sunbeam pouring through window (quality-gated)
		var beam := _add_box(parent, Vector3(wx, 1.80, wz + 1.35), Vector3(1.18, 2.75, 0.06), _sunbeam_mat)
		beam.rotation_degrees = Vector3(38.0, 0.0, 0.0)
		beam.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_sunbeam_nodes.append(beam)


func _build_teacher_desk(col_root: Node3D, parent: Node3D, x: float, z: float, accent: Color) -> void:
	var desk_top := _mat(WOOD, 0.48, 0.0, 0.04, _wood_tex)
	var desk_body := _mat(WOOD_DARK, 0.62)
	var chair_seat := _mat(accent.darkened(0.05), 0.58)
	var lamp_shade := _mat(Color(1.0, 0.90, 0.54), 0.20, 1.55)
	var metal_mat := _mat(METAL_DARK, 0.40, 0.0, 0.35)

	# Desk tabletop + pedestal + modesty panel
	_add_box(parent, Vector3(x, 0.78, z), Vector3(1.68, 0.09, 0.84), desk_top)
	_add_box(parent, Vector3(x, 0.42, z + 0.34), Vector3(1.56, 0.68, 0.08), desk_body)
	_add_box(parent, Vector3(x - 0.62, 0.38, z), Vector3(0.36, 0.74, 0.72), desk_body)
	_add_box(parent, Vector3(x + 0.72, 0.38, z), Vector3(0.10, 0.74, 0.72), desk_body)

	# Desk props: book stack + warm desk lamp + apple
	_add_box(parent, Vector3(x + 0.36, 0.87, z + 0.05), Vector3(0.34, 0.08, 0.26), _mat(accent, 0.55))
	_add_box(parent, Vector3(x + 0.34, 0.94, z + 0.03), Vector3(0.30, 0.06, 0.23), _mat(GOLD, 0.50))
	_add_cyl(parent, Vector3(x - 0.55, 0.98, z - 0.16), 0.035, 0.32, metal_mat)
	var shade := _add_cyl(parent, Vector3(x - 0.55, 1.18, z - 0.16), 0.14, 0.16, lamp_shade)
	shade.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_add_sph(parent, Vector3(x + 0.05, 0.89, z - 0.15), 0.065, _mat(Color(0.86, 0.22, 0.20), 0.35))

	# Teacher chair behind desk
	var cz := z - 0.56
	_add_box(parent, Vector3(x, 0.48, cz), Vector3(0.56, 0.08, 0.52), chair_seat)
	_add_box(parent, Vector3(x, 0.82, cz - 0.24), Vector3(0.54, 0.58, 0.08), chair_seat)
	_add_cyl(parent, Vector3(x, 0.24, cz), 0.05, 0.48, metal_mat)
	_add_cyl(parent, Vector3(x, 0.04, cz), 0.28, 0.06, metal_mat)

	# Solid collider for desk + chair
	_add_collider(col_root, Vector3(x, 0.55, z - 0.16), Vector3(1.76, 1.10, 1.34))


func _build_student_desk_pair(col_root: Node3D, parent: Node3D, x: float, z: float, accent: Color) -> void:
	var top_mat := _mat(WOOD_LIGHT, 0.52, 0.0, 0.02, _wood_tex)
	var leg_mat := _mat(METAL_DARK, 0.45, 0.0, 0.35)
	var shelf_mat := _mat(WOOD, 0.65)
	var chair_mat := _mat(accent.lerp(TERRA, 0.25), 0.58)
	var page_mat := _mat(Color(0.98, 0.98, 0.95), 0.85)
	var pencil_mat := _mat(GOLD, 0.45)

	# Twin desk tabletop + book tray + 4 metal legs
	_add_box(parent, Vector3(x, 0.72, z), Vector3(1.86, 0.08, 0.70), top_mat)
	_add_box(parent, Vector3(x, 0.56, z), Vector3(1.66, 0.05, 0.54), shelf_mat)
	for lx in [-0.84, 0.84]:
		for lz in [-0.28, 0.28]:
			_add_cyl(parent, Vector3(x + lx, 0.35, z + lz), 0.032, 0.70, leg_mat)

	# Notebooks & pencils on desk
	for nx in [-0.46, 0.46]:
		var nb := _add_box(parent, Vector3(x + nx, 0.77, z - 0.02), Vector3(0.38, 0.025, 0.28), page_mat)
		nb.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		var pen := _add_box(parent, Vector3(x + nx + 0.24, 0.77, z + 0.04), Vector3(0.03, 0.025, 0.22), pencil_mat)
		pen.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

	# Two student chairs tucked behind desk (+Z side)
	var cz := z + 0.56
	for sx: float in [-0.46, 0.46]:
		var ch_x: float = x + sx
		_add_box(parent, Vector3(ch_x, 0.44, cz), Vector3(0.46, 0.06, 0.44), chair_mat)
		_add_box(parent, Vector3(ch_x, 0.74, cz + 0.20), Vector3(0.46, 0.46, 0.06), chair_mat)
		for clx in [-0.18, 0.18]:
			for clz in [-0.16, 0.16]:
				_add_cyl(parent, Vector3(ch_x + clx, 0.22, cz + clz), 0.022, 0.44, leg_mat)

	# Clean combined collider around desk+chairs
	_add_collider(col_root, Vector3(x, 0.48, z + 0.22), Vector3(1.94, 0.96, 1.24))


# ------------------------------------------------------------------ themed wall posters & 3D decor

func _build_themed_decor(col_root: Node3D, parent: Node3D, cx: float, mid_z: float, theme: String, accent: Color, _subj_name: String) -> void:
	var west_x := cx - ROOM_WIDTH * 0.5 + 0.22
	var east_x := cx + ROOM_WIDTH * 0.5 - 0.22

	match theme:
		"science":
			_add_poster(parent, Vector3(west_x, 2.45, mid_z - 1.4), PI * 0.5, Color(0.09, 0.44, 0.52), "العلوم والتجارب", "H₂O  •  O₂  •  CO₂")
			_add_poster(parent, Vector3(west_x, 2.45, mid_z + 1.6), PI * 0.5, Color(0.14, 0.52, 0.36), "دورة الطبيعة", "ضوء • ماء • حياة")
			# 3D Glowing Atom sculpture mounted on East wall
			var atom_root := Node3D.new()
			atom_root.position = Vector3(east_x - 0.18, 2.55, mid_z - 1.2)
			atom_root.rotation.y = -PI * 0.5
			parent.add_child(atom_root)
			_add_sph(atom_root, Vector3.ZERO, 0.20, _mat(GOLD, 0.22, 0.85))
			var orbit_mat := _mat(Color(0.24, 0.82, 0.96), 0.25, 0.55)
			for rot_z in [0.0, 60.0, 120.0]:
				var ring := MeshInstance3D.new()
				var tm := TorusMesh.new()
				tm.inner_radius = 0.62
				tm.outer_radius = 0.69
				ring.mesh = tm
				ring.material_override = orbit_mat
				ring.rotation_degrees = Vector3(68.0, 0.0, rot_z)
				ring.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
				atom_root.add_child(ring)
			# Lab shelf with glowing Erlenmeyer flasks on East wall
			_build_side_shelf(col_root, parent, east_x - 0.32, mid_z + 1.5, accent)
			var flask_cols := [Color(0.16, 0.86, 0.52), Color(0.22, 0.76, 0.98), Color(0.95, 0.62, 0.18)]
			for fi in range(3):
				var fz := mid_z + 1.5 + float(fi - 1) * 0.56
				_add_cone(parent, Vector3(east_x - 0.30, 1.24, fz), 0.17, 0.34, _mat(flask_cols[fi], 0.18, 0.65))
				_add_cyl(parent, Vector3(east_x - 0.30, 1.48, fz), 0.055, 0.18, _mat(Color(0.86, 0.95, 1.0), 0.12, 0.25))

		"math":
			_add_poster(parent, Vector3(west_x, 2.45, mid_z - 1.4), PI * 0.5, Color(0.14, 0.36, 0.72), "+  −  ×  ÷  =", "١  ٢  ٣  ٤  ٥  π")
			_add_poster(parent, Vector3(west_x, 2.45, mid_z + 1.6), PI * 0.5, Color(0.36, 0.26, 0.68), "الأشكال الهندسية", "△  ○  □  ◇")
			_add_poster(parent, Vector3(east_x, 2.45, mid_z - 1.4), -PI * 0.5, Color(0.10, 0.48, 0.44), "جدول الضرب", "٧ × ٨ = ٥٦")
			# 3D Geometric Solids display on East shelf
			_build_side_shelf(col_root, parent, east_x - 0.32, mid_z + 1.5, accent)
			_add_box(parent, Vector3(east_x - 0.30, 1.26, mid_z + 0.95), Vector3(0.32, 0.32, 0.32), _mat(TERRA, 0.38))
			_add_cone(parent, Vector3(east_x - 0.30, 1.30, mid_z + 1.50), 0.18, 0.40, _mat(GOLD, 0.32, 0.22))
			_add_sph(parent, Vector3(east_x - 0.30, 1.26, mid_z + 2.04), 0.17, _mat(Color(0.20, 0.56, 0.92), 0.32))

		"arabic":
			_add_poster(parent, Vector3(west_x, 2.45, mid_z - 1.4), PI * 0.5, Color(0.08, 0.38, 0.34), "أ   ب   ت   ث", "ج   ح   خ   ض")
			_add_poster(parent, Vector3(west_x, 2.45, mid_z + 1.6), PI * 0.5, Color(0.68, 0.44, 0.12), "لغتي الجميلة", "اقرأ • اكتب • أبدع")
			_add_poster(parent, Vector3(east_x, 2.45, mid_z - 1.4), -PI * 0.5, Color(0.12, 0.42, 0.28), "حروف الهجاء", "ع  غ  ف  ق  ك  ل")
			_build_bookshelf(col_root, parent, east_x - 0.32, mid_z + 1.5, accent)

		"english":
			_add_poster(parent, Vector3(west_x, 2.45, mid_z - 1.4), PI * 0.5, Color(0.28, 0.24, 0.68), "A  B  C  D", "Hello!  Read & Grow")
			_add_poster(parent, Vector3(west_x, 2.45, mid_z + 1.6), PI * 0.5, Color(0.12, 0.46, 0.72), "E  F  G  H", "Words • Stories")
			_add_poster(parent, Vector3(east_x, 2.45, mid_z - 1.4), -PI * 0.5, Color(0.76, 0.30, 0.36), "English Corner", "Speak • Listen")
			_build_bookshelf(col_root, parent, east_x - 0.32, mid_z + 1.5, accent)

		"social":
			# Large stylized procedural World Map relief on West wall
			_build_world_map_poster(parent, Vector3(west_x, 2.45, mid_z), PI * 0.5)
			_add_poster(parent, Vector3(east_x, 2.45, mid_z - 1.4), -PI * 0.5, Color(0.66, 0.38, 0.18), "التاريخ والجغرافيا", "القارات • الحضارات")
			# 3D Classroom Globe + Golden Pyramid on East shelf
			_build_side_shelf(col_root, parent, east_x - 0.32, mid_z + 1.5, accent)
			_add_cyl(parent, Vector3(east_x - 0.30, 1.16, mid_z + 1.15), 0.12, 0.16, _mat(WOOD_DARK, 0.55))
			_add_sph(parent, Vector3(east_x - 0.30, 1.46, mid_z + 1.15), 0.24, _mat(Color(0.16, 0.52, 0.84), 0.35))
			_add_box(parent, Vector3(east_x - 0.48, 1.50, mid_z + 1.18), Vector3(0.08, 0.16, 0.18), _mat(Color(0.24, 0.66, 0.32), 0.7))
			_add_cone(parent, Vector3(east_x - 0.30, 1.28, mid_z + 1.85), 0.22, 0.38, _mat(GOLD, 0.40, 0.15))

		"kg":
			_add_poster(parent, Vector3(west_x, 2.45, mid_z - 1.4), PI * 0.5, Color(0.92, 0.42, 0.48), "أ   ب   ت", "A   B   C")
			_add_poster(parent, Vector3(west_x, 2.45, mid_z + 1.6), PI * 0.5, Color(0.20, 0.66, 0.54), "١   ٢   ٣", "1   2   3")
			# Giant colorful 3D play shapes & letters on East wall
			_build_side_shelf(col_root, parent, east_x - 0.32, mid_z + 1.4, Color(0.96, 0.62, 0.16))
			_add_box(parent, Vector3(east_x - 0.30, 1.30, mid_z + 0.80), Vector3(0.38, 0.38, 0.38), _mat(Color(0.95, 0.34, 0.36), 0.40))
			_add_sph(parent, Vector3(east_x - 0.30, 1.30, mid_z + 1.40), 0.22, _mat(Color(0.22, 0.64, 0.96), 0.35))
			_add_cone(parent, Vector3(east_x - 0.30, 1.34, mid_z + 2.00), 0.22, 0.44, _mat(GOLD, 0.32, 0.35))
			_build_wall_star_badge(parent, Vector3(east_x - 0.10, 2.55, mid_z - 1.4), -PI * 0.5, GOLD)

		_:
			# Default: stars + books
			_add_poster(parent, Vector3(west_x, 2.45, mid_z - 1.4), PI * 0.5, accent.darkened(0.10), "نجوم التميز", "تعلّم كل يوم")
			_add_poster(parent, Vector3(west_x, 2.45, mid_z + 1.6), PI * 0.5, TEAL, "مكتبة الفصل", "اقرأ • فكّر • أبدع")
			_build_wall_star_badge(parent, Vector3(east_x - 0.10, 2.55, mid_z - 1.4), -PI * 0.5, GOLD)
			_build_bookshelf(col_root, parent, east_x - 0.32, mid_z + 1.5, accent)


func _add_poster(parent: Node3D, pos: Vector3, rot_y: float, bg_col: Color, title: String, subtitle: String) -> void:
	var p := Node3D.new()
	p.position = pos
	p.rotation.y = rot_y
	parent.add_child(p)
	_add_box(p, Vector3.ZERO, Vector3(2.25, 1.42, 0.06), _mat(WOOD, 0.55))
	_add_box(p, Vector3(0.0, 0.0, 0.03), Vector3(2.06, 1.24, 0.04), _mat(bg_col, 0.62))
	_add_label3d(p, title, Vector3(0.0, 0.22, 0.08), 52, Color(1.0, 0.98, 0.92), 0.0048, false)
	_add_label3d(p, subtitle, Vector3(0.0, -0.24, 0.08), 38, GOLD, 0.0044, false)


func _build_world_map_poster(parent: Node3D, pos: Vector3, rot_y: float) -> void:
	var m := Node3D.new()
	m.position = pos
	m.rotation.y = rot_y
	parent.add_child(m)
	_add_box(m, Vector3.ZERO, Vector3(3.40, 1.80, 0.07), _mat(WOOD_DARK, 0.55))
	_add_box(m, Vector3(0.0, 0.0, 0.04), Vector3(3.18, 1.58, 0.04), _mat(Color(0.14, 0.48, 0.78), 0.50))
	var land_g := _mat(Color(0.28, 0.66, 0.34), 0.75)
	var land_s := _mat(Color(0.86, 0.74, 0.44), 0.80)
	# Procedural stylized continents (Americas, Africa/Middle East, Eurasia, Australia)
	_add_box(m, Vector3(-1.02, 0.24, 0.08), Vector3(0.62, 0.52, 0.04), land_g)
	_add_box(m, Vector3(-0.82, -0.30, 0.08), Vector3(0.36, 0.52, 0.04), land_g)
	_add_box(m, Vector3(0.04, -0.10, 0.08), Vector3(0.54, 0.64, 0.04), land_s)
	_add_box(m, Vector3(0.54, 0.32, 0.08), Vector3(1.16, 0.50, 0.04), land_g)
	_add_box(m, Vector3(1.04, -0.38, 0.08), Vector3(0.42, 0.30, 0.04), land_s)
	# Golden compass badge
	_add_sph(m, Vector3(-1.26, -0.50, 0.09), 0.13, _mat(GOLD, 0.30, 0.35))
	_add_label3d(m, "خريطة العالم", Vector3(0.0, 0.64, 0.10), 42, Color.WHITE, 0.0044, false)


func _build_wall_star_badge(parent: Node3D, pos: Vector3, rot_y: float, col: Color) -> void:
	var s := Node3D.new()
	s.position = pos
	s.rotation.y = rot_y
	parent.add_child(s)
	var smat := _mat(col, 0.26, 0.65, 0.35)
	_add_sph(s, Vector3.ZERO, 0.22, smat)
	for rz in [0.0, 45.0, 90.0, 135.0]:
		var ray := _add_box(s, Vector3.ZERO, Vector3(0.92, 0.16, 0.10), smat)
		ray.rotation_degrees.z = rz
		ray.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF


func _build_side_shelf(col_root: Node3D, parent: Node3D, x: float, z: float, accent: Color) -> void:
	var wood_m := _mat(WOOD, 0.58, 0.0, 0.0, _wood_tex)
	var back_m := _mat(accent.darkened(0.15), 0.65)
	_add_box(parent, Vector3(x, 0.54, z), Vector3(0.48, 1.06, 2.05), wood_m)
	_add_box(parent, Vector3(x + 0.18, 0.54, z), Vector3(0.08, 0.96, 1.92), back_m)
	_add_collider(col_root, Vector3(x, 0.55, z), Vector3(0.56, 1.10, 2.10))


func _build_bookshelf(col_root: Node3D, parent: Node3D, x: float, z: float, accent: Color) -> void:
	var wood_m := _mat(WOOD, 0.58, 0.0, 0.0, _wood_tex)
	_add_box(parent, Vector3(x, 0.96, z), Vector3(0.46, 1.92, 1.85), wood_m)
	var bcols := [accent, TERRA, GOLD, Color(0.18, 0.48, 0.84), Color(0.56, 0.30, 0.72), TEAL]
	for shelf_y in [0.55, 1.15, 1.65]:
		for bi in range(6):
			var bz := z - 0.65 + float(bi) * 0.26
			var bh := 0.28 + float((bi * 7) % 3) * 0.04
			var book := _add_box(parent, Vector3(x - 0.14, shelf_y + bh * 0.5 - 0.12, bz), Vector3(0.22, bh, 0.18), _mat(bcols[bi % bcols.size()], 0.55))
			book.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_add_collider(col_root, Vector3(x, 0.96, z), Vector3(0.54, 1.92, 1.92))


func _build_potted_plant(parent: Node3D, pos: Vector3, s: float) -> void:
	var p := Node3D.new()
	p.position = pos
	parent.add_child(p)
	_add_cyl(p, Vector3(0.0, 0.22 * s, 0.0), 0.20 * s, 0.44 * s, _mat(TERRA, 0.72))
	var leaf_m := _mat(Color(0.20, 0.58, 0.28), 0.85)
	_add_sph(p, Vector3(0.0, 0.60 * s, 0.0), 0.26 * s, leaf_m)
	_add_sph(p, Vector3(0.14 * s, 0.54 * s, 0.10 * s), 0.19 * s, _mat(Color(0.28, 0.68, 0.34), 0.85))
	_add_sph(p, Vector3(-0.14 * s, 0.56 * s, -0.08 * s), 0.18 * s, leaf_m)


# ------------------------------------------------------------------ classification & colors

func _classify_subject_theme(subj: Dictionary, subj_name: String) -> String:
	var stype := str(subj.get("subjectType", subj.get("subject_type", ""))).to_lower()
	var grade := str(subj.get("gradeLevel", subj.get("grade_level", ""))).to_lower()
	var low := subj_name.to_lower()

	if grade.find("kg") != -1 or grade.find("روضة") != -1 or grade.find("رياض") != -1 or grade.find("تمهيد") != -1 \
			or low.find("kg") != -1 or low.find("روضة") != -1 or low.find("تمهيد") != -1 or low.find("حضانة") != -1 or low.find("كي جي") != -1:
		return "kg"
	if stype == "science" or low.find("علوم") != -1 or low.find("science") != -1 or low.find("فيزياء") != -1 or low.find("كيمياء") != -1 or low.find("أحياء") != -1:
		return "science"
	if stype == "math" or low.find("رياضيات") != -1 or low.find("حساب") != -1 or low.find("math") != -1 or low.find("جبر") != -1 or low.find("هندسة") != -1 or low.find("ضرب") != -1:
		return "math"
	if stype == "arabic" or low.find("عرب") != -1 or low.find("نحو") != -1 or low.find("قراءة") != -1 or low.find("دين") != -1 or low.find("قرآن") != -1:
		return "arabic"
	if stype == "english" or low.find("إنجليز") != -1 or low.find("انجليز") != -1 or low.find("english") != -1 or low.find("connect") != -1:
		return "english"
	if stype == "social" or low.find("دراسات") != -1 or low.find("تاريخ") != -1 or low.find("جغرافيا") != -1 or low.find("اجتماع") != -1 or low.find("history") != -1 or low.find("geography") != -1:
		return "social"
	return "default"


func _pick_distinct_door_color(hex_str: String, idx: int, used: Array[Color]) -> Color:
	var clean_hex := hex_str.strip_edges()
	var candidate := Color.html(clean_hex) if Color.html_is_valid(clean_hex) else Color(-1, -1, -1)
	if candidate.r >= 0.0 and not _is_color_too_close(candidate, used):
		return candidate
	# Cycle curated palette until we find an unused distinct color
	for step in range(DOOR_PALETTE.size()):
		var c: Color = DOOR_PALETTE[(idx + step) % DOOR_PALETTE.size()]
		if not _is_color_too_close(c, used):
			return c
	# Beyond 12 doors, shift hue cleanly so every single door remains distinct
	var hue := fmod(float(idx) * 0.61803398875, 1.0)
	return Color.from_hsv(hue, 0.68, 0.72)


func _is_color_too_close(c: Color, used: Array[Color]) -> bool:
	for u in used:
		var d := absf(c.r - u.r) + absf(c.g - u.g) + absf(c.b - u.b)
		if d < 0.24:
			return true
	return false


# ------------------------------------------------------------------ shared procedural textures & primitives

func _init_procedural_textures() -> void:
	# Subtle procedural wood grain (64x64)
	var w_img := Image.create(64, 64, false, Image.FORMAT_RGBA8)
	for y in range(64):
		for x in range(64):
			var grain := sin(float(y) * 0.65 + sin(float(x) * 0.18) * 2.0) * 0.045
			var plank := -0.05 if (y % 16 == 0) else 0.0
			var v := clampf(0.95 + grain + plank, 0.78, 1.0)
			w_img.set_pixel(x, y, Color(v, v * 0.99, v * 0.96, 1.0))
	_wood_tex = ImageTexture.create_from_image(w_img)

	# Subtle warm plaster variation (64x64)
	var p_img := Image.create(64, 64, false, Image.FORMAT_RGBA8)
	var rng := RandomNumberGenerator.new()
	rng.seed = 4421
	for y in range(64):
		for x in range(64):
			var n := rng.randf_range(-0.025, 0.025)
			var v := clampf(0.97 + n, 0.90, 1.0)
			p_img.set_pixel(x, y, Color(v, v, v * 0.98, 1.0))
	_plaster_tex = ImageTexture.create_from_image(p_img)

	# Terrazzo tile grid (64x64)
	var f_img := Image.create(64, 64, false, Image.FORMAT_RGBA8)
	for y in range(64):
		for x in range(64):
			var grout := (x % 32 == 0) or (y % 32 == 0)
			var speck := 0.92 if ((x * 13 + y * 29) % 47 == 0) else 0.98
			var v := 0.85 if grout else speck
			f_img.set_pixel(x, y, Color(v, v * 0.99, v * 0.97, 1.0))
	_floor_tex = ImageTexture.create_from_image(f_img)

	# Soft translucent sunbeam shaderless material (zero depth write)
	_sunbeam_mat = StandardMaterial3D.new()
	_sunbeam_mat.albedo_color = Color(1.0, 0.95, 0.74, 0.11)
	_sunbeam_mat.emission_enabled = true
	_sunbeam_mat.emission = Color(1.0, 0.92, 0.65)
	_sunbeam_mat.emission_energy_multiplier = 0.45
	_sunbeam_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_sunbeam_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_sunbeam_mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	_sunbeam_mat.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED


func _mat(color: Color, rough: float = 0.72, emission: float = 0.0, metallic: float = 0.0, tex: Texture2D = null) -> StandardMaterial3D:
	var key := "%d_%d_%d_%d_%d_%d_%d" % [
		int(color.r * 255.0), int(color.g * 255.0), int(color.b * 255.0),
		int(rough * 100.0), int(emission * 100.0), int(metallic * 100.0),
		tex.get_instance_id() if tex != null else 0
	]
	if _mat_cache.has(key):
		return _mat_cache[key]
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = rough
	m.metallic = metallic
	if tex != null:
		m.albedo_texture = tex
		m.uv1_triplanar = true
		m.uv1_scale = Vector3(0.45, 0.45, 0.45)
	if emission > 0.0:
		m.emission_enabled = true
		m.emission = color
		m.emission_energy_multiplier = emission
	_mat_cache[key] = m
	return m


func _get_box_mesh(size: Vector3) -> BoxMesh:
	var key := "%.2f_%.2f_%.2f" % [size.x, size.y, size.z]
	if _box_cache.has(key):
		return _box_cache[key]
	var bm := BoxMesh.new()
	bm.size = size
	_box_cache[key] = bm
	return bm


func _get_cyl_mesh(r_top: float, r_bot: float, h: float) -> CylinderMesh:
	var key := "%.2f_%.2f_%.2f" % [r_top, r_bot, h]
	if _cyl_cache.has(key):
		return _cyl_cache[key]
	var cm := CylinderMesh.new()
	cm.top_radius = r_top
	cm.bottom_radius = r_bot
	cm.height = h
	cm.radial_segments = 14
	_cyl_cache[key] = cm
	return cm


func _get_sph_mesh(r: float) -> SphereMesh:
	var key := "%.2f" % r
	if _sph_cache.has(key):
		return _sph_cache[key]
	var sm := SphereMesh.new()
	sm.radius = r
	sm.height = r * 2.0
	sm.radial_segments = 14
	sm.rings = 10
	_sph_cache[key] = sm
	return sm


func _add_box(parent: Node3D, pos: Vector3, size: Vector3, mat: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.mesh = _get_box_mesh(size)
	mi.material_override = mat
	mi.position = pos
	parent.add_child(mi)
	return mi


func _add_cyl(parent: Node3D, pos: Vector3, radius: float, height: float, mat: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.mesh = _get_cyl_mesh(radius, radius, height)
	mi.material_override = mat
	mi.position = pos
	parent.add_child(mi)
	return mi


func _add_cone(parent: Node3D, pos: Vector3, radius: float, height: float, mat: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.mesh = _get_cyl_mesh(0.015, radius, height)
	mi.material_override = mat
	mi.position = pos
	parent.add_child(mi)
	return mi


func _add_sph(parent: Node3D, pos: Vector3, radius: float, mat: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.mesh = _get_sph_mesh(radius)
	mi.material_override = mat
	mi.position = pos
	parent.add_child(mi)
	return mi


func _add_collider(parent: Node3D, pos: Vector3, size: Vector3) -> void:
	var body := StaticBody3D.new()
	var shape := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = size
	shape.shape = box
	shape.position = pos
	body.add_child(shape)
	parent.add_child(body)


func _add_label3d(
	parent: Node3D,
	text: String,
	pos: Vector3,
	size_px: int,
	color: Color,
	pixel: float = 0.0055,
	billboard: bool = false,
	rot_y: float = 0.0
) -> Label3D:
	var l := Label3D.new()
	l.text = text
	l.font = _bold
	l.font_size = size_px
	l.pixel_size = pixel
	l.modulate = color
	l.outline_size = 10
	l.outline_modulate = Color(0.04, 0.12, 0.11, 0.96)
	if billboard:
		l.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	l.shaded = false
	l.text_direction = TextServer.DIRECTION_RTL
	l.language = "ar"
	l.position = pos
	l.rotation.y = rot_y
	parent.add_child(l)
	return l
