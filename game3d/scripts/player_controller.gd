extends CharacterBody3D
class_name PlayerController

## Stylized 3D student character with walk/run, procedural limb swing + bob,
## smooth turning, soft contact shadow, visibly held Star Blaster («بلاستر النجوم»),
## collision-aware third-person SpringArm3D orbit camera, and smooth Classroom Aim Mode camera.

signal step_taken

const WALK_SPEED := 4.6
const RUN_SPEED := 7.6
const GRAVITY := 22.0

var input_enabled: bool = false
var virtual_move: Vector2 = Vector2.ZERO
var virtual_run: bool = false
var orbit_yaw: float = 0.0
var orbit_pitch: float = -0.24

var _model_root: Node3D
var _body_pivot: Node3D
var _left_leg: Node3D
var _right_leg: Node3D
var _left_arm: Node3D
var _right_arm: Node3D
var _backpack: Node3D
var _blaster_root: Node3D
var _blaster_muzzle: Node3D
var _blaster_tip_mat: StandardMaterial3D
var _cam_pivot: Node3D
var _spring_arm: SpringArm3D
var _camera: Camera3D
var _aim_camera: Camera3D

var _walk_phase: float = 0.0
var _last_step_half: int = 0
var _idle_time: float = 0.0
var _dragging_mouse: bool = false
var _attract_mode: bool = true
var _is_portrait: bool = false
var _in_yard: bool = false
var _camera_zone: String = "" # "" = legacy Main.tscn mode; "courtyard" | "corridor" | "classroom"
var _target_spring_len: float = 4.35
var _target_pivot_y: float = 1.48
var _cur_pivot_y: float = 1.48
var _target_fov: float = 60.0

# Aim Mode state
var _aim_mode: bool = false
var _aim_feedback_pose: bool = false
var _aim_cam_pos: Vector3 = Vector3.ZERO
var _aim_look_target: Vector3 = Vector3.ZERO
var _aim_world_point: Vector3 = Vector3.ZERO
var _aim_cam_fov: float = 58.0
var _aim_base_yaw: float = PI
var _saved_pos: Vector3 = Vector3.ZERO
var _saved_model_yaw: float = PI
var _saved_orbit_yaw: float = 0.0
var _saved_orbit_pitch: float = -0.22
var _blaster_recoil: float = 0.0
var _screen_shake: float = 0.0
var _celebrate_time: float = 0.0


func _ready() -> void:
	collision_layer = 2
	collision_mask = 1
	_build_collider()
	_build_character_mesh()
	_build_camera_rig()


func get_camera() -> Camera3D:
	return _aim_camera if (_aim_mode and _aim_camera != null) else _camera


func is_portrait() -> bool:
	return _is_portrait


func set_attract_mode(active: bool) -> void:
	_attract_mode = active
	if not active:
		orbit_pitch = -0.22


func set_facing_yaw(yaw_rad: float) -> void:
	if _model_root:
		_model_root.rotation.y = yaw_rad


func set_in_yard(in_yard: bool) -> void:
	if _in_yard == in_yard and _camera_zone == "":
		return
	_in_yard = in_yard
	if _camera_zone == "":
		_recompute_camera_targets()


func set_camera_zone(zone: String) -> void:
	if _camera_zone == zone:
		return
	_camera_zone = zone
	_in_yard = (zone == "courtyard")
	_recompute_camera_targets()


func add_orbit_delta(dx: float, dy: float) -> void:
	if _aim_mode:
		return
	orbit_yaw -= dx * 0.0065
	var max_pitch := deg_to_rad(-6.0) if (_camera_zone == "corridor" or _camera_zone == "classroom") else deg_to_rad(-4.0)
	orbit_pitch = clampf(orbit_pitch - dy * 0.0055, deg_to_rad(-46.0), max_pitch)


func enter_aim_mode(anchor: Dictionary) -> void:
	if not _aim_mode:
		_saved_pos = position
		_saved_model_yaw = _model_root.rotation.y if _model_root else PI
		_saved_orbit_yaw = orbit_yaw
		_saved_orbit_pitch = orbit_pitch

	_aim_mode = true
	_aim_feedback_pose = false
	_blaster_recoil = 0.0
	_dragging_mouse = false
	velocity = Vector3.ZERO

	var stand_pos: Vector3 = anchor.get("student_stand_portrait", anchor["student_stand"]) if _is_portrait else anchor["student_stand"]
	position = stand_pos
	var target_center: Vector3 = anchor["target_center"]
	_aim_world_point = target_center

	# Face student smoothly toward the floating targets / whiteboard (-Z)
	var to_t := target_center - stand_pos
	_aim_base_yaw = atan2(to_t.x, to_t.z)
	if _model_root:
		_model_root.rotation.y = _aim_base_yaw

	_recompute_aim_camera(anchor)
	if _aim_camera:
		_aim_camera.fov = _aim_cam_fov
		_aim_camera.global_position = _aim_cam_pos
		_aim_camera.look_at(_aim_look_target, Vector3.UP)
		_aim_camera.current = true


func update_aim_camera_for_anchor(anchor: Dictionary) -> void:
	if not _aim_mode:
		return
	var stand_pos: Vector3 = anchor.get("student_stand_portrait", anchor["student_stand"]) if _is_portrait else anchor["student_stand"]
	position = stand_pos
	var target_center: Vector3 = anchor["target_center"]
	var to_t := target_center - stand_pos
	_aim_base_yaw = atan2(to_t.x, to_t.z)
	_recompute_aim_camera(anchor)


## Golden-slice celebration: both arms up with happy jumps for ~1.6s.
func celebrate() -> void:
	_celebrate_time = 1.6


func set_aim_feedback_pose(active: bool) -> void:
	_aim_feedback_pose = active
	if active:
		_blaster_recoil = minf(_blaster_recoil, 0.15)


func _recompute_aim_camera(anchor: Dictionary) -> void:
	var center_x: float = float(anchor["center_x"])
	var side_sign: float = float(anchor["side_sign"])
	var target_center: Vector3 = anchor["target_center"]
	var look_z: float = target_center.z

	if _is_portrait:
		# Portrait mobile: all 4 targets in upper-middle band, student + raised Star Blaster in lower-left above fire button
		var cam_z_p: float = float(anchor.get("cam_z_portrait", -4.35))
		var cam_y_p: float = float(anchor.get("cam_y_portrait", 2.28))
		_aim_cam_pos = Vector3(target_center.x - 0.08 * side_sign, cam_y_p, cam_z_p)
		_aim_look_target = Vector3(target_center.x - 0.08 * side_sign, 1.92, look_z)
		_aim_cam_fov = 66.0
	else:
		# Desktop 16:9: student with toy Star Blaster framed cleanly in lower-left foreground, teacher left, 4 targets center-right
		var cam_z_d: float = float(anchor.get("cam_z", -4.05))
		var cam_y_d: float = float(anchor.get("cam_y", 2.02))
		_aim_cam_pos = Vector3(center_x + 0.12 * side_sign, cam_y_d, cam_z_d)
		_aim_look_target = Vector3(target_center.x - 0.35 * side_sign, 2.08, look_z)
		_aim_cam_fov = 55.0


func exit_aim_mode() -> void:
	if not _aim_mode:
		return
	_aim_mode = false
	_aim_feedback_pose = false
	_blaster_recoil = 0.0
	_screen_shake = 0.0
	position = _saved_pos
	orbit_yaw = _saved_orbit_yaw
	orbit_pitch = _saved_orbit_pitch
	if _model_root:
		_model_root.rotation.y = _saved_model_yaw
	if _camera:
		_camera.current = true
	_recompute_camera_targets()
	snap_camera()


func set_aim_world_point(world_pt: Vector3) -> void:
	_aim_world_point = world_pt


func trigger_blaster_recoil(shake_amount: float = 0.055) -> void:
	_blaster_recoil = 0.65
	_screen_shake = maxf(_screen_shake, shake_amount)


func get_blaster_muzzle_world_pos() -> Vector3:
	if _blaster_muzzle and is_inside_tree():
		return _blaster_muzzle.global_position
	return global_position + Vector3(0.25, 1.15, -0.55)


func _unhandled_input(event: InputEvent) -> void:
	if not input_enabled or _aim_mode:
		_dragging_mouse = false
		return
	if event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_LEFT or mb.button_index == MOUSE_BUTTON_RIGHT:
			_dragging_mouse = mb.pressed
	elif event is InputEventMouseMotion and _dragging_mouse:
		var mm := event as InputEventMouseMotion
		add_orbit_delta(mm.relative.x, mm.relative.y)


func _physics_process(delta: float) -> void:
	if _aim_mode:
		velocity = Vector3.ZERO
		_animate_aim_pose(delta)
		_update_aim_camera(delta)
		return

	if not is_on_floor():
		velocity.y -= GRAVITY * delta
	else:
		velocity.y = 0.0

	var move_2d := Vector2.ZERO
	var running := false

	if input_enabled:
		var ix := 0.0
		var iy := 0.0
		if Input.is_action_pressed(&"move_right") or Input.is_physical_key_pressed(KEY_D) or Input.is_physical_key_pressed(KEY_RIGHT):
			ix += 1.0
		if Input.is_action_pressed(&"move_left") or Input.is_physical_key_pressed(KEY_A) or Input.is_physical_key_pressed(KEY_LEFT):
			ix -= 1.0
		if Input.is_action_pressed(&"move_back") or Input.is_physical_key_pressed(KEY_S) or Input.is_physical_key_pressed(KEY_DOWN):
			iy += 1.0
		if Input.is_action_pressed(&"move_forward") or Input.is_physical_key_pressed(KEY_W) or Input.is_physical_key_pressed(KEY_UP):
			iy -= 1.0

		move_2d = Vector2(ix, iy) + virtual_move
		if move_2d.length() > 1.0:
			move_2d = move_2d.normalized()

		running = virtual_run or Input.is_action_pressed(&"run") or Input.is_physical_key_pressed(KEY_SHIFT)

	var speed := RUN_SPEED if running else WALK_SPEED

	if move_2d.length() > 0.06:
		var cam_basis := Basis(Vector3.UP, orbit_yaw)
		var world_dir := (cam_basis * Vector3(move_2d.x, 0.0, move_2d.y)).normalized()
		velocity.x = lerpf(velocity.x, world_dir.x * speed, minf(1.0, delta * 12.0))
		velocity.z = lerpf(velocity.z, world_dir.z * speed, minf(1.0, delta * 12.0))

		var target_angle := atan2(world_dir.x, world_dir.z)
		_model_root.rotation.y = lerp_angle(_model_root.rotation.y, target_angle, minf(1.0, delta * 11.0))
	else:
		velocity.x = lerpf(velocity.x, 0.0, minf(1.0, delta * 14.0))
		velocity.z = lerpf(velocity.z, 0.0, minf(1.0, delta * 14.0))

	move_and_slide()
	_animate_character(delta, running)
	_update_camera(delta)


func _animate_aim_pose(delta: float) -> void:
	_idle_time += delta
	_blaster_recoil = clampf(_blaster_recoil - delta * 7.5, 0.0, 0.65)

	var settle := minf(1.0, delta * 12.0)
	_left_leg.rotation.x = lerpf(_left_leg.rotation.x, 0.0, settle)
	_right_leg.rotation.x = lerpf(_right_leg.rotation.x, 0.0, settle)
	_right_arm.rotation.x = lerpf(_right_arm.rotation.x, -0.20, settle)
	_right_arm.rotation.z = lerpf(_right_arm.rotation.z, 0.12, settle)
	_body_pivot.position.y = lerpf(_body_pivot.position.y, sin(_idle_time * 2.4) * 0.014, settle)
	_body_pivot.rotation.z = lerpf(_body_pivot.rotation.z, 0.0, settle)
	_backpack.rotation.x = lerpf(_backpack.rotation.x, 0.0, settle)

	if _aim_feedback_pose:
		# Relaxed natural pose in feedback: face forward toward board and lower blaster gently
		_model_root.rotation.y = lerp_angle(_model_root.rotation.y, _aim_base_yaw, minf(1.0, delta * 8.0))
		_left_arm.rotation.x = lerpf(_left_arm.rotation.x, -0.62, minf(1.0, delta * 10.0))
		_left_arm.rotation.z = lerpf(_left_arm.rotation.z, -0.06, settle)
		if _blaster_root:
			_blaster_root.position.y = lerpf(_blaster_root.position.y, -0.39, minf(1.0, delta * 14.0))
			_blaster_root.rotation_degrees.x = lerpf(_blaster_root.rotation_degrees.x, 50.0, minf(1.0, delta * 12.0))
		if _blaster_tip_mat:
			_blaster_tip_mat.emission_energy_multiplier = 1.45 + sin(_idle_time * 4.5) * 0.22
		return

	# Aim student body & raised blaster arm (_left_arm = anatomical right hand on viewer's right!) toward target
	# Clamp yaw around _aim_base_yaw so aiming at side targets never twists arm broadside/oversized
	var to_target := _aim_world_point - global_position
	var raw_yaw := atan2(to_target.x, to_target.z)
	var yaw_delta := clampf(angle_difference(_aim_base_yaw, raw_yaw), -0.20, 0.20)
	var desired_yaw := _aim_base_yaw + yaw_delta
	_model_root.rotation.y = lerp_angle(_model_root.rotation.y, desired_yaw, minf(1.0, delta * 9.0))

	var horiz := maxf(0.5, Vector2(to_target.x, to_target.z).length())
	var pitch := clampf(atan2(to_target.y - 1.15, horiz), -0.18, 0.42)
	var arm_target_x := clampf(-1.24 - pitch * 0.72 - _blaster_recoil * 0.16, -1.62, -0.88)
	_left_arm.rotation.x = lerpf(_left_arm.rotation.x, arm_target_x, minf(1.0, delta * 16.0))
	_left_arm.rotation.z = lerpf(_left_arm.rotation.z, -0.08, settle)

	if _blaster_root:
		_blaster_root.position.y = lerpf(_blaster_root.position.y, -0.39 + _blaster_recoil * 0.025, minf(1.0, delta * 22.0))
		_blaster_root.rotation_degrees.x = lerpf(_blaster_root.rotation_degrees.x, clampf(72.0 - _blaster_recoil * 10.0, 56.0, 76.0), minf(1.0, delta * 18.0))
	if _blaster_tip_mat:
		_blaster_tip_mat.emission_energy_multiplier = 1.85 + sin(_idle_time * 6.5) * 0.30 + _blaster_recoil * 1.4


func _update_aim_camera(delta: float) -> void:
	if not _aim_camera:
		return
	_screen_shake = maxf(0.0, _screen_shake - delta * 3.8)
	var shake_off := Vector3.ZERO
	if _screen_shake > 0.001:
		var s := _screen_shake * _screen_shake
		shake_off = Vector3(
			sin(_idle_time * 58.0) * s * 0.22,
			cos(_idle_time * 73.0) * s * 0.18,
			0.0
		)
	_aim_camera.fov = lerpf(_aim_camera.fov, _aim_cam_fov, minf(1.0, delta * 8.0))
	_aim_camera.global_position = _aim_camera.global_position.lerp(_aim_cam_pos + shake_off, minf(1.0, delta * 9.0))
	_aim_camera.look_at(_aim_look_target + shake_off * 0.35, Vector3.UP)


func _animate_character(delta: float, running: bool) -> void:
	_idle_time += delta
	if _celebrate_time > 0.0:
		_celebrate_time -= delta
		var hop := absf(sin(_idle_time * 9.0))
		_body_pivot.position.y = hop * 0.34
		_body_pivot.rotation.z = sin(_idle_time * 9.0) * 0.08
		_left_arm.rotation.z = lerpf(_left_arm.rotation.z, 2.55 + sin(_idle_time * 11.0) * 0.25, minf(1.0, delta * 12.0))
		_right_arm.rotation.z = lerpf(_right_arm.rotation.z, -2.55 - sin(_idle_time * 11.0) * 0.25, minf(1.0, delta * 12.0))
		_left_arm.rotation.x = lerpf(_left_arm.rotation.x, -0.25, minf(1.0, delta * 12.0))
		_right_arm.rotation.x = lerpf(_right_arm.rotation.x, -0.25, minf(1.0, delta * 12.0))
		_left_leg.rotation.x = lerpf(_left_leg.rotation.x, 0.22, minf(1.0, delta * 10.0))
		_right_leg.rotation.x = lerpf(_right_leg.rotation.x, -0.22, minf(1.0, delta * 10.0))
		return
	var horiz_speed := Vector2(velocity.x, velocity.z).length()
	if horiz_speed > 0.25:
		var freq := 11.5 if running else 8.2
		_walk_phase += delta * freq
		var swing := sin(_walk_phase) * (0.70 if running else 0.46)
		_left_leg.rotation.x = swing
		_right_leg.rotation.x = -swing
		# _left_arm (anatomical right hand on viewer's right) holds the Star Blaster lowered comfortably
		_left_arm.rotation.x = -0.26 - swing * 0.36
		_left_arm.rotation.z = -0.06
		_right_arm.rotation.x = swing * 0.85
		_right_arm.rotation.z = 0.0
		_body_pivot.position.y = absf(cos(_walk_phase)) * (0.09 if running else 0.05)
		_body_pivot.rotation.z = sin(_walk_phase) * 0.035
		_backpack.rotation.x = 0.04 + absf(sin(_walk_phase)) * 0.07

		var cur_half := int(floor(_walk_phase / PI))
		if cur_half != _last_step_half:
			_last_step_half = cur_half
			step_taken.emit()
	else:
		var settle := minf(1.0, delta * 10.0)
		_left_leg.rotation.x = lerpf(_left_leg.rotation.x, 0.0, settle)
		_right_leg.rotation.x = lerpf(_right_leg.rotation.x, 0.0, settle)
		_left_arm.rotation.x = lerpf(_left_arm.rotation.x, -0.22, settle)
		_left_arm.rotation.z = lerpf(_left_arm.rotation.z, -0.06, settle)
		_right_arm.rotation.x = lerpf(_right_arm.rotation.x, 0.0, settle)
		_right_arm.rotation.z = lerpf(_right_arm.rotation.z, 0.0, settle)
		_body_pivot.position.y = lerpf(_body_pivot.position.y, sin(_idle_time * 2.6) * 0.016, settle)
		_body_pivot.rotation.z = lerpf(_body_pivot.rotation.z, 0.0, settle)
		_backpack.rotation.x = lerpf(_backpack.rotation.x, 0.0, settle)

	if _blaster_root:
		_blaster_root.position.y = lerpf(_blaster_root.position.y, -0.39, minf(1.0, delta * 12.0))
		_blaster_root.rotation_degrees.x = lerpf(_blaster_root.rotation_degrees.x, 42.0, minf(1.0, delta * 10.0))
	if _blaster_tip_mat:
		_blaster_tip_mat.emission_energy_multiplier = 1.25 + sin(_idle_time * 3.5) * 0.2


func _update_camera(delta: float) -> void:
	if _attract_mode:
		orbit_yaw = sin(_idle_time * 0.35) * 0.22
		orbit_pitch = -0.20
	_cur_pivot_y = lerpf(_cur_pivot_y, _target_pivot_y, minf(1.0, delta * 8.0))
	_cam_pivot.global_position = _cam_pivot.global_position.lerp(
		global_position + Vector3(0.0, _cur_pivot_y, 0.0),
		minf(1.0, delta * 12.0)
	)
	_cam_pivot.rotation.y = lerp_angle(_cam_pivot.rotation.y, orbit_yaw, minf(1.0, delta * 12.0))
	_spring_arm.rotation.x = lerpf(_spring_arm.rotation.x, orbit_pitch, minf(1.0, delta * 12.0))
	var spring_rate := 9.0 if _target_spring_len < _spring_arm.spring_length else 5.5
	_spring_arm.spring_length = lerpf(_spring_arm.spring_length, _target_spring_len, minf(1.0, delta * spring_rate))
	if _camera:
		_camera.fov = lerpf(_camera.fov, _target_fov, minf(1.0, delta * 6.5))


func _build_collider() -> void:
	var cs := CollisionShape3D.new()
	var cap := CapsuleShape3D.new()
	cap.radius = 0.34
	cap.height = 1.54
	cs.shape = cap
	cs.position = Vector3(0.0, 0.77, 0.0)
	add_child(cs)


func _build_camera_rig() -> void:
	_cam_pivot = Node3D.new()
	_cam_pivot.top_level = true
	add_child(_cam_pivot)

	_spring_arm = SpringArm3D.new()
	var cam_sphere := SphereShape3D.new()
	cam_sphere.radius = 0.34
	_spring_arm.shape = cam_sphere
	_spring_arm.spring_length = _target_spring_len
	_spring_arm.margin = 0.16
	_spring_arm.collision_mask = 1
	_spring_arm.add_excluded_object(get_rid())
	_spring_arm.rotation.x = orbit_pitch
	_cam_pivot.add_child(_spring_arm)

	_camera = Camera3D.new()
	_camera.fov = 60.0
	_camera.near = 0.12
	_camera.far = 150.0
	_camera.current = true
	_spring_arm.add_child(_camera)

	# Dedicated aim camera outside SpringArm3D so spring physics never overrides aim framing
	_aim_camera = Camera3D.new()
	_aim_camera.top_level = true
	_aim_camera.fov = 56.0
	_aim_camera.near = 0.1
	_aim_camera.far = 150.0
	_aim_camera.current = false
	add_child(_aim_camera)


func update_camera_for_viewport(vp_size: Vector2) -> void:
	if not _camera or not _spring_arm:
		return
	_is_portrait = vp_size.y > vp_size.x
	if not _aim_mode:
		_recompute_camera_targets()
		_spring_arm.spring_length = _target_spring_len


func _recompute_camera_targets() -> void:
	if not _camera or not _spring_arm:
		return
	if _camera_zone != "":
		match _camera_zone:
			"corridor":
				_target_fov = 74.0 if _is_portrait else 68.0
				_target_spring_len = 3.55 if _is_portrait else 3.25
				_target_pivot_y = 1.88 if _is_portrait else 1.84
			"classroom":
				_target_fov = 72.0 if _is_portrait else 64.0
				_target_spring_len = 3.20 if _is_portrait else 2.85
				_target_pivot_y = 1.74 if _is_portrait else 1.70
			_:
				_target_fov = 68.0 if _is_portrait else 58.0
				_target_spring_len = 5.35 if _is_portrait else 4.90
				_target_pivot_y = 1.58 if _is_portrait else 1.54
		return
	_target_pivot_y = 1.48
	if _is_portrait:
		_target_fov = 74.0 if _in_yard else 72.0
		_target_spring_len = 5.65 if _in_yard else 4.95
	else:
		_target_fov = 62.0 if _in_yard else 58.0
		_target_spring_len = 5.15 if _in_yard else 4.35
	_camera.fov = _target_fov


func snap_camera() -> void:
	if _aim_mode:
		return
	_cur_pivot_y = _target_pivot_y
	if _cam_pivot:
		_cam_pivot.global_position = global_position + Vector3(0.0, _cur_pivot_y, 0.0)
		_cam_pivot.rotation.y = orbit_yaw
	if _spring_arm:
		_spring_arm.rotation.x = orbit_pitch
		_spring_arm.spring_length = _target_spring_len
	if _camera:
		_camera.fov = _target_fov


func _build_character_mesh() -> void:
	_model_root = Node3D.new()
	_model_root.rotation.y = PI
	add_child(_model_root)

	var shadow_disc := _make_contact_shadow(0.42)
	shadow_disc.position = Vector3(0.0, 0.015, 0.0)
	_model_root.add_child(shadow_disc)

	_body_pivot = Node3D.new()
	_model_root.add_child(_body_pivot)

	var skin := _mat(Color(0.95, 0.79, 0.65), 0.56, 0.22)
	var polo := _mat(Color(0.08, 0.54, 0.47), 0.48, 0.36)
	var collar := _mat(Color(0.98, 0.98, 0.95), 0.55, 0.20)
	var shorts := _mat(Color(0.15, 0.24, 0.40), 0.62, 0.24)
	var shoe := _mat(Color(0.95, 0.39, 0.27), 0.40, 0.28)
	var sole := _mat(Color(0.97, 0.97, 0.96), 0.58, 0.15)
	var hair := _mat(Color(0.14, 0.11, 0.08), 0.52, 0.34)
	var bag := _mat(Color(0.96, 0.73, 0.12), 0.42, 0.34)
	var bag_trim := _mat(Color(0.09, 0.42, 0.36), 0.48, 0.28)
	var eye := _mat(Color(0.07, 0.08, 0.11), 0.15, 0.0)
	var white := _mat(Color(1.0, 1.0, 1.0), 0.20, 0.0)
	var cheek := _mat(Color(0.96, 0.60, 0.56), 0.65, 0.0)

	_left_leg = Node3D.new()
	_left_leg.position = Vector3(-0.115, 0.64, 0.0)
	_body_pivot.add_child(_left_leg)
	_build_leg(_left_leg, shorts, skin, shoe, sole)

	_right_leg = Node3D.new()
	_right_leg.position = Vector3(0.115, 0.64, 0.0)
	_body_pivot.add_child(_right_leg)
	_build_leg(_right_leg, shorts, skin, shoe, sole)

	var torso := _capsule(0.205, 0.50, polo)
	torso.position = Vector3(0.0, 0.87, 0.0)
	_body_pivot.add_child(torso)

	var collar_ring := _sphere(0.135, collar)
	collar_ring.scale = Vector3(1.15, 0.38, 1.1)
	collar_ring.position = Vector3(0.0, 1.11, 0.0)
	_body_pivot.add_child(collar_ring)

	_left_arm = Node3D.new()
	_left_arm.position = Vector3(-0.245, 1.04, 0.0)
	_body_pivot.add_child(_left_arm)
	_build_arm(_left_arm, polo, skin)

	_right_arm = Node3D.new()
	_right_arm.position = Vector3(0.245, 1.04, 0.0)
	_body_pivot.add_child(_right_arm)
	_build_arm(_right_arm, polo, skin)

	# Friendly colorful toy Star Blaster («بلاستر النجوم») held visibly in anatomical right hand (_left_arm)!
	_build_star_blaster(_left_arm)

	_backpack = Node3D.new()
	_backpack.position = Vector3(0.0, 0.89, -0.20)
	_body_pivot.add_child(_backpack)
	var bag_main := _box(Vector3(0.29, 0.34, 0.14), bag)
	_backpack.add_child(bag_main)
	var bag_pocket := _box(Vector3(0.22, 0.15, 0.05), bag_trim)
	bag_pocket.position = Vector3(0.0, -0.06, -0.08)
	_backpack.add_child(bag_pocket)

	var head := _sphere(0.215, skin)
	head.position = Vector3(0.0, 1.33, 0.0)
	_body_pivot.add_child(head)

	var hair_cap := _sphere(0.224, hair)
	hair_cap.position = Vector3(0.0, 1.375, -0.022)
	hair_cap.scale = Vector3(1.03, 0.88, 1.04)
	_body_pivot.add_child(hair_cap)

	var tuft := _sphere(0.072, hair)
	tuft.position = Vector3(0.035, 1.555, 0.095)
	tuft.scale = Vector3(1.3, 0.7, 1.0)
	_body_pivot.add_child(tuft)

	for ex in [-0.074, 0.074]:
		var e := _sphere(0.031, eye)
		e.position = Vector3(ex, 1.34, 0.192)
		_body_pivot.add_child(e)
		var g := _sphere(0.012, white)
		g.position = Vector3(ex + 0.010, 1.352, 0.218)
		_body_pivot.add_child(g)
		var ch := _sphere(0.028, cheek)
		ch.scale = Vector3(1.2, 0.7, 0.4)
		ch.position = Vector3(ex * 1.48, 1.29, 0.185)
		_body_pivot.add_child(ch)


func _build_star_blaster(hand_arm: Node3D) -> void:
	# Playful, compact toy-sized star wand/blaster (rounded pastel-bright body, glowing star crystal tip)
	_blaster_root = Node3D.new()
	_blaster_root.position = Vector3(-0.015, -0.39, 0.04)
	_blaster_root.rotation_degrees = Vector3(42.0, 0.0, 0.0)
	_blaster_root.scale = Vector3(0.90, 0.90, 0.90)
	hand_arm.add_child(_blaster_root)

	var body_mat := _mat(Color(0.14, 0.68, 0.92), 0.28, 0.42) # Bright friendly sky-aqua toy plastic
	var trim_mat := _mat(Color(0.99, 0.96, 0.88), 0.34, 0.25)
	var accent_mat := _mat(Color(0.96, 0.44, 0.34), 0.32, 0.35) # Coral toy fins

	var crystal_mat := StandardMaterial3D.new()
	crystal_mat.albedo_color = Color(0.50, 0.96, 1.0)
	crystal_mat.emission_enabled = true
	crystal_mat.emission = Color(0.32, 0.90, 1.0)
	crystal_mat.emission_energy_multiplier = 1.45
	crystal_mat.roughness = 0.15

	_blaster_tip_mat = StandardMaterial3D.new()
	_blaster_tip_mat.albedo_color = Color(1.0, 0.84, 0.16)
	_blaster_tip_mat.emission_enabled = true
	_blaster_tip_mat.emission = Color(1.0, 0.76, 0.10)
	_blaster_tip_mat.emission_energy_multiplier = 1.4
	_blaster_tip_mat.roughness = 0.20

	# Rounded grip handle (seated directly in hand)
	var grip := _capsule(0.032, 0.13, trim_mat)
	grip.position = Vector3(0.0, 0.0, 0.0)
	grip.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_blaster_root.add_child(grip)

	# Rounded toy body capsule seated compactly over the hand
	var body := _capsule(0.056, 0.25, body_mat)
	body.position = Vector3(0.0, -0.05, 0.06)
	body.rotation_degrees.x = 90.0
	body.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_blaster_root.add_child(body)

	# Glowing star energy bubble on top of toy body
	var chamber := _sphere(0.048, crystal_mat)
	chamber.position = Vector3(0.0, -0.02, 0.10)
	chamber.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_blaster_root.add_child(chamber)

	# Playful coral toy side wings
	for sx in [-0.058, 0.058]:
		var fin := _box(Vector3(0.032, 0.026, 0.11), accent_mat)
		fin.position = Vector3(sx, -0.04, 0.05)
		fin.rotation_degrees.z = 22.0 if sx > 0.0 else -22.0
		fin.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_blaster_root.add_child(fin)

	# Glowing golden 3D star emitter tip at front (+Z = 0.19)
	var star_tip := Node3D.new()
	star_tip.position = Vector3(0.0, -0.05, 0.19)
	_blaster_root.add_child(star_tip)

	var core := _sphere(0.042, _blaster_tip_mat)
	core.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	star_tip.add_child(core)
	for rot_z in [0.0, 60.0, 120.0]:
		var ray := _box(Vector3(0.12, 0.028, 0.028), _blaster_tip_mat)
		ray.rotation_degrees.z = rot_z
		ray.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		star_tip.add_child(ray)

	_blaster_muzzle = Node3D.new()
	_blaster_muzzle.position = Vector3(0.0, -0.05, 0.23)
	_blaster_root.add_child(_blaster_muzzle)


func _build_leg(parent: Node3D, shorts: Material, skin: Material, shoe: Material, sole: Material) -> void:
	var upper := _capsule(0.078, 0.30, shorts)
	upper.position = Vector3(0.0, -0.14, 0.0)
	parent.add_child(upper)
	var lower := _capsule(0.062, 0.34, skin)
	lower.position = Vector3(0.0, -0.40, 0.0)
	parent.add_child(lower)
	var foot := _box(Vector3(0.14, 0.10, 0.24), shoe)
	foot.position = Vector3(0.0, -0.57, 0.04)
	parent.add_child(foot)
	var s := _box(Vector3(0.15, 0.032, 0.25), sole)
	s.position = Vector3(0.0, -0.625, 0.04)
	parent.add_child(s)


func _build_arm(parent: Node3D, sleeve: Material, skin: Material) -> void:
	var shoulder := _sphere(0.074, sleeve)
	parent.add_child(shoulder)
	var upper := _capsule(0.068, 0.22, sleeve)
	upper.position = Vector3(0.0, -0.09, 0.0)
	parent.add_child(upper)
	var fore := _capsule(0.054, 0.24, skin)
	fore.position = Vector3(0.0, -0.26, 0.0)
	parent.add_child(fore)
	var hand := _sphere(0.062, skin)
	hand.position = Vector3(0.0, -0.39, 0.0)
	parent.add_child(hand)


func _make_contact_shadow(radius: float) -> MeshInstance3D:
	var img := Image.create(32, 32, false, Image.FORMAT_RGBA8)
	for y in range(32):
		for x in range(32):
			var dx := (float(x) + 0.5) / 16.0 - 1.0
			var dy := (float(y) + 0.5) / 16.0 - 1.0
			var d := sqrt(dx * dx + dy * dy)
			var a := clampf(1.0 - d, 0.0, 1.0)
			a = a * a * 0.38
			img.set_pixel(x, y, Color(0.05, 0.08, 0.08, a))
	var tex := ImageTexture.create_from_image(img)
	var mat := StandardMaterial3D.new()
	mat.albedo_texture = tex
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	var mi := MeshInstance3D.new()
	var pm := PlaneMesh.new()
	pm.size = Vector2(radius * 2.0, radius * 2.0)
	mi.mesh = pm
	mi.material_override = mat
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return mi


func _mat(color: Color, rough: float, rim_strength: float = 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = rough
	if rim_strength > 0.0:
		m.rim_enabled = true
		m.rim = rim_strength
		m.rim_tint = 0.45
	return m


func _sphere(r: float, mat: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var s := SphereMesh.new()
	s.radius = r
	s.height = r * 2.0
	s.radial_segments = 16
	s.rings = 10
	mi.mesh = s
	mi.material_override = mat
	return mi


func _capsule(r: float, h: float, mat: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var c := CapsuleMesh.new()
	c.radius = r
	c.height = h
	c.radial_segments = 12
	c.rings = 6
	mi.mesh = c
	mi.material_override = mat
	return mi


func _box(size: Vector3, mat: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var b := BoxMesh.new()
	b.size = size
	mi.mesh = b
	mi.material_override = mat
	return mi
