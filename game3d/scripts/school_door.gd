extends Node3D
class_name SchoolDoor

## Hinged stylized classroom or double-leaf yard exit door with glass upper pane and brass handle.
## Smoothly swings open when the player approaches or interacts.

signal door_opened

@export var open_angle_deg: float = -92.0
@export var auto_open_radius: float = 3.1

var is_open: bool = false
var _target_angle: float = 0.0
var _current_angle: float = 0.0
var _hinge: Node3D
var _hinge_right: Node3D = null
var _was_open_audio: bool = false


func build(accent_color: Color = Color(0.08, 0.42, 0.37), double_wide: bool = false) -> void:
	var frame_mat := StandardMaterial3D.new()
	frame_mat.albedo_color = Color(0.32, 0.22, 0.15)
	frame_mat.roughness = 0.72

	var door_mat := StandardMaterial3D.new()
	door_mat.albedo_color = accent_color
	door_mat.roughness = 0.52

	var trim_mat := StandardMaterial3D.new()
	trim_mat.albedo_color = accent_color.lightened(0.18)
	trim_mat.roughness = 0.48

	var glass_mat := StandardMaterial3D.new()
	glass_mat.albedo_color = Color(0.80, 0.95, 1.0, 0.34)
	glass_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	glass_mat.roughness = 0.06
	glass_mat.metallic = 0.20
	glass_mat.rim_enabled = true
	glass_mat.rim = 0.40
	glass_mat.rim_tint = 0.75

	var brass_mat := StandardMaterial3D.new()
	brass_mat.albedo_color = Color(0.96, 0.79, 0.22)
	brass_mat.metallic = 0.72
	brass_mat.roughness = 0.22

	if not double_wide:
		# Single classroom door (width 1.6m, height 2.45m, centered at x=0)
		var left_jamb := _make_box(Vector3(0.12, 2.52, 0.28), frame_mat)
		left_jamb.position = Vector3(-0.84, 1.26, 0.0)
		add_child(left_jamb)

		var right_jamb := _make_box(Vector3(0.12, 2.52, 0.28), frame_mat)
		right_jamb.position = Vector3(0.84, 1.26, 0.0)
		add_child(right_jamb)

		var top_jamb := _make_box(Vector3(1.80, 0.14, 0.30), frame_mat)
		top_jamb.position = Vector3(0.0, 2.50, 0.0)
		add_child(top_jamb)

		_hinge = Node3D.new()
		_hinge.position = Vector3(-0.78, 0.0, 0.0)
		add_child(_hinge)
		_build_leaf(_hinge, 1.52, 1.0, door_mat, trim_mat, glass_mat, brass_mat)
	else:
		# Wide double-leaf sunlit exit door leading to the games yard (width 2.52m, height 2.56m)
		auto_open_radius = 4.2
		open_angle_deg = -98.0

		var left_jamb := _make_box(Vector3(0.14, 2.66, 0.32), frame_mat)
		left_jamb.position = Vector3(-1.32, 1.33, 0.0)
		add_child(left_jamb)

		var right_jamb := _make_box(Vector3(0.14, 2.66, 0.32), frame_mat)
		right_jamb.position = Vector3(1.32, 1.33, 0.0)
		add_child(right_jamb)

		var top_jamb := _make_box(Vector3(2.78, 0.16, 0.34), frame_mat)
		top_jamb.position = Vector3(0.0, 2.62, 0.0)
		add_child(top_jamb)

		_hinge = Node3D.new()
		_hinge.position = Vector3(-1.24, 0.0, 0.0)
		add_child(_hinge)
		_build_leaf(_hinge, 1.22, 1.0, door_mat, trim_mat, glass_mat, brass_mat)

		_hinge_right = Node3D.new()
		_hinge_right.position = Vector3(1.24, 0.0, 0.0)
		add_child(_hinge_right)
		_build_leaf(_hinge_right, 1.22, -1.0, door_mat, trim_mat, glass_mat, brass_mat)


func _build_leaf(
	parent: Node3D,
	w: float,
	dir: float,
	door_mat: Material,
	trim_mat: Material,
	glass_mat: Material,
	brass_mat: Material
) -> void:
	var half_w := w * 0.5 * dir
	var stile_w := 0.20
	var glass_w := maxf(0.4, w - stile_w * 2.0)

	# Lower solid panel
	var lower := _make_box(Vector3(w, 1.24, 0.08), door_mat)
	lower.position = Vector3(half_w, 0.64, 0.0)
	parent.add_child(lower)

	# Upper stiles + top rail around big sunlit glass pane
	var stile_near := _make_box(Vector3(stile_w, 1.18, 0.08), door_mat)
	stile_near.position = Vector3((stile_w * 0.5) * dir, 1.85, 0.0)
	parent.add_child(stile_near)

	var stile_far := _make_box(Vector3(stile_w, 1.18, 0.08), door_mat)
	stile_far.position = Vector3((w - stile_w * 0.5) * dir, 1.85, 0.0)
	parent.add_child(stile_far)

	var top_rail := _make_box(Vector3(glass_w, 0.20, 0.08), door_mat)
	top_rail.position = Vector3(half_w, 2.34, 0.0)
	parent.add_child(top_rail)

	var glass := _make_box(Vector3(glass_w, 0.98, 0.03), glass_mat)
	glass.position = Vector3(half_w, 1.75, 0.0)
	glass.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(glass)

	var inset := _make_box(Vector3(w * 0.72, 0.78, 0.10), trim_mat)
	inset.position = Vector3(half_w, 0.64, 0.0)
	inset.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(inset)

	var handle_x := (w - 0.20) * dir
	for hz in [0.07, -0.07]:
		var handle := _make_box(Vector3(0.16, 0.05, 0.06), brass_mat)
		handle.position = Vector3(handle_x, 1.08, hz)
		handle.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		parent.add_child(handle)

	var body := AnimatableBody3D.new()
	body.sync_to_physics = false
	var shape := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(w, 2.44, 0.10)
	shape.shape = box
	shape.position = Vector3(half_w, 1.22, 0.0)
	body.add_child(shape)
	parent.add_child(body)


func update_proximity(player_pos: Vector3, delta: float) -> void:
	var dist := Vector2(global_position.x - player_pos.x, global_position.z - player_pos.z).length()
	var should_open := dist < auto_open_radius
	if should_open != is_open:
		is_open = should_open
		_target_angle = deg_to_rad(open_angle_deg) if is_open else 0.0
		if is_open and not _was_open_audio:
			_was_open_audio = true
			door_opened.emit()
		elif not is_open:
			_was_open_audio = false
	_current_angle = lerpf(_current_angle, _target_angle, minf(1.0, delta * 5.8))
	if _hinge:
		_hinge.rotation.y = _current_angle
	if _hinge_right:
		_hinge_right.rotation.y = -_current_angle


func force_open() -> void:
	if not is_open:
		is_open = true
		_target_angle = deg_to_rad(open_angle_deg)
		door_opened.emit()


func _make_box(size: Vector3, mat: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var m := BoxMesh.new()
	m.size = size
	mi.mesh = m
	mi.material_override = mat
	return mi
