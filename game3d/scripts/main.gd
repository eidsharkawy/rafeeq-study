extends Node3D

## Main orchestrator for مدرسة رفيق 3D (Godot 4.7, GL Compatibility, Web-first).
## Connects procedural WorldBuilder (school + connected outdoor games yard with 13 stations
## and kickable soccer ball), PlayerController (with visibly held Star Blaster «بلاستر النجوم»),
## StarBlasterAim (floating 3D classroom answer targets, projectiles, celebration/splash VFX),
## TeacherNPCs, SchoolDoors, ApiClient, AudioSynth, SettingsManager, Arabic RTL GameHUD,
## guarded Web haptics, and same-origin HTML iframe game overlay.

const TEACHER_INTERACT_DIST := 3.6
const STATION_INTERACT_DIST := 3.8
const FIRE_COOLDOWN_SEC := 0.35
const KEYBOARD_AIM_SPEED := 540.0

var _font: Font
var _bold_font: Font

var _world: WorldBuilder
var _player: PlayerController
var _aim: StarBlasterAim
var _api: ApiClient
var _audio: AudioSynth
var _settings: SettingsManager
var _hud: GameHUD

var _started: bool = false
var _nearest_teacher: TeacherNPC = null
var _active_teacher: TeacherNPC = null
var _nearest_portal: Dictionary = {}
const PORTAL_INTERACT_DIST := 3.1
const PORTAL_ENTER_DIST := 1.15
var _nearest_station: GameStation = null
var _active_station: GameStation = null
var _active_question_id: String = ""
var _active_subject_name: String = ""
var _active_question_prompt: String = ""
var _active_question_options: Array = []
var _last_chosen_answer: String = ""
var _answered_classroom_q: bool = false
var _has_live_session: bool = false
var _overlay_open: bool = false
var _objective_state: int = -1
var _qa_stats_timer: float = 0.0

# Round 4 Star Blaster Aim Mode state
var _aim_active: bool = false
var _aim_locked: bool = false
var _graded_for_question: bool = false
var _submission_in_flight: bool = false
var _fire_cooldown: float = 0.0
var _active_aim_anchor: Dictionary = {}
var _crosshair_pos: Vector2 = Vector2(640.0, 360.0)
var _tab_target_idx: int = -1
var _last_tap_target_idx: int = -1
var _last_tap_time_ms: int = 0
var _pending_retry_choice: String = ""
var _pending_retry_hit_idx: int = -1
var _feedback_delay_timer: float = 0.0
var _pending_feedback: Dictionary = {}
var _shots_fired: int = 0
var _submissions_sent: int = 0
var _last_aim_result: String = "none"


func _ready() -> void:
	# Golden-slice trial build lives at /game3d-golden/ (or ?golden=1);
	# the old school at /game3d/ keeps running this scene unchanged.
	if _is_golden_route():
		get_tree().change_scene_to_file.call_deferred("res://scenes/Golden.tscn")
		return
	_load_fonts()

	_audio = AudioSynth.new()
	add_child(_audio)

	_api = ApiClient.new()
	add_child(_api)

	if OS.has_feature("web"):
		_init_game_overlay_bridge()

	_world = WorldBuilder.new()
	add_child(_world)
	_world.build_school(_font, _bold_font)

	_aim = StarBlasterAim.new()
	add_child(_aim)
	_aim.setup(_bold_font)
	_aim.hovered_target_changed.connect(_on_aim_hovered_changed)
	_aim.projectile_arrived_target.connect(_on_aim_projectile_arrived)
	_aim.projectile_missed.connect(_on_aim_projectile_missed)

	for door in _world.doors:
		door.door_opened.connect(func() -> void: _audio.play_door())

	if _world.soccer_ball:
		_world.soccer_ball.ball_kicked.connect(func() -> void: _audio.play_kick())
		_world.soccer_ball.goal_scored.connect(func(_side: String) -> void:
			_audio.play_correct()
			_hud.show_toast("هدف رائع!", Color(0.11, 0.58, 0.38), 2.5)
		)

	_player = PlayerController.new()
	var spawn_yard := _consume_yard_spawn_flag()
	if spawn_yard:
		_player.position = Vector3(17.2, 0.05, 0.85)
		_player.orbit_yaw = -PI * 0.5
		_player.orbit_pitch = -0.24
	else:
		_player.position = Vector3(0.0, 0.05, 0.15)
		_player.orbit_yaw = 0.0
		_player.orbit_pitch = -0.20
	add_child(_player)
	if spawn_yard:
		_player.set_facing_yaw(PI * 0.5)
		_player.set_in_yard(true)
	_player.step_taken.connect(func() -> void: _audio.play_step())
	get_viewport().size_changed.connect(_on_viewport_size_changed)
	_player.update_camera_for_viewport(get_viewport().get_visible_rect().size)
	_player.snap_camera()
	_world.update_zone_visibility(_player.global_position.x)

	_settings = SettingsManager.new()
	add_child(_settings)
	_settings.setup(_world.sun_light, _world)
	_audio.set_muted(_settings.muted)

	_hud = GameHUD.new()
	add_child(_hud)
	_hud.setup(_font, _bold_font, _api.demo_mode)
	_sync_settings()

	_connect_signals()
	_setup_demo_qa_hook()
	_load_session()
	_refresh_objective()


func _on_viewport_size_changed() -> void:
	var sz := get_viewport().get_visible_rect().size
	_player.update_camera_for_viewport(sz)
	if _aim_active and not _active_aim_anchor.is_empty():
		_player.update_aim_camera_for_anchor(_active_aim_anchor)
		_crosshair_pos = _clamp_crosshair(_crosshair_pos)


func _load_fonts() -> void:
	var base: Font = load("res://fonts/Cairo.ttf")
	var med := FontVariation.new()
	med.base_font = base
	med.variation_opentype = { 2003265652: 500 } # 'wght' = 500
	_font = med

	var bold := FontVariation.new()
	bold.base_font = base
	bold.variation_opentype = { 2003265652: 700 } # 'wght' = 700
	_bold_font = bold


func _connect_signals() -> void:
	_hud.start_pressed.connect(_on_start_pressed)
	_hud.interact_pressed.connect(_try_interact)
	_hud.answer_selected.connect(_on_answer_selected)
	_hud.next_question_pressed.connect(_on_next_question)
	_hud.retry_question_pressed.connect(_on_next_question)
	_hud.question_closed.connect(_on_question_closed)
	_hud.station_play_pressed.connect(_on_station_play_pressed)
	_hud.station_fullpage_pressed.connect(_on_station_fullpage_pressed)
	_hud.station_closed.connect(_on_station_closed)
	_hud.login_submitted.connect(_on_login_submitted)

	# Round 4 Star Blaster Aim signals
	_hud.aim_fire_pressed.connect(_try_fire_star_blaster)
	_hud.aim_close_pressed.connect(_on_question_closed)
	_hud.aim_fallback_pressed.connect(_on_aim_fallback_pressed)
	_hud.aim_retry_submit_pressed.connect(_on_aim_retry_submit)
	_hud.aim_pointer_moved.connect(_on_aim_pointer_moved)
	_hud.aim_pointer_clicked.connect(_on_aim_pointer_clicked)
	_hud.aim_touch_tapped.connect(_on_aim_touch_tapped)
	_hud.aim_touch_dragged.connect(_on_aim_touch_dragged)

	_hud.quality_selected.connect(func(q: int) -> void:
		_audio.play_click()
		_settings.set_quality(q, true)
	)
	_hud.mute_toggled.connect(func(m: bool) -> void:
		_settings.set_muted(m)
		_audio.set_muted(m)
		if not m:
			_audio.play_click()
	)
	_hud.fps_toggled.connect(func(enabled: bool) -> void:
		_audio.play_click()
		_settings.set_show_fps(enabled)
	)
	_hud.run_toggled.connect(func(running: bool) -> void:
		_player.virtual_run = running
		_audio.play_click()
	)
	_hud.joystick_changed.connect(func(v: Vector2) -> void:
		_player.virtual_move = v
	)
	_hud.camera_dragged.connect(func(dx: float, dy: float) -> void:
		_player.add_orbit_delta(dx, dy)
	)
	_settings.settings_changed.connect(_sync_settings)
	_settings.auto_low_triggered.connect(func() -> void:
		_hud.show_toast("تم خفض الجودة تلقائياً لأداء أسرع", Color(0.24, 0.42, 0.44), 3.0)
	)


func _sync_settings() -> void:
	_audio.set_muted(_settings.muted)
	if _aim:
		_aim.set_particles_allowed(_settings.particles_enabled)
	_hud.sync_settings_ui(_settings.quality, _settings.muted, _settings.show_fps, _settings.particles_enabled, _settings.vignette_enabled)


func _on_start_pressed() -> void:
	_started = true
	_audio.unlock()
	_hud.hide_start_screen()
	_player.set_attract_mode(false)
	_update_player_control()


func _update_player_control() -> void:
	var allow := _started and not _hud.is_any_modal_open() and not _overlay_open and not _aim_active
	_player.input_enabled = allow
	if not allow:
		_player.virtual_move = Vector2.ZERO


func _process(delta: float) -> void:
	_poll_overlay_state()
	_world.update_world(delta)

	var p_pos := _player.global_position
	var in_yard := p_pos.x > 12.15
	_player.set_in_yard(in_yard)
	_world.update_zone_visibility(p_pos.x)

	for door in _world.doors:
		door.update_proximity(p_pos, delta)

	_world.update_portal_doors(p_pos, delta)

	if _world.soccer_ball:
		_world.soccer_ball.update_ball(p_pos, _player.velocity, delta)

	var best_teacher: TeacherNPC = null
	var best_t_dist := TEACHER_INTERACT_DIST
	for t in _world.teachers:
		t.update_npc(p_pos, delta)
		var d := Vector2(t.global_position.x - p_pos.x, t.global_position.z - p_pos.z).length()
		if d < best_t_dist:
			best_t_dist = d
			best_teacher = t

	var best_station: GameStation = null
	var best_s_dist := STATION_INTERACT_DIST
	for st in _world.stations:
		var sd := st.update_station(p_pos, delta)
		if sd < best_s_dist:
			best_s_dist = sd
			best_station = st

	_nearest_teacher = best_teacher
	_nearest_station = best_station

	_nearest_portal = {}
	var best_p_dist := PORTAL_INTERACT_DIST
	for portal in _world.subject_portals:
		var pp: Vector3 = portal["pos"]
		var pd := Vector2(pp.x - p_pos.x, pp.z - p_pos.z).length()
		if pd < best_p_dist:
			best_p_dist = pd
			_nearest_portal = portal

	# Stepping through an open portal doorway takes the player into that
	# subject's classroom — same destination as pressing E at the door.
	if _started and not _aim_active and not _overlay_open and not _hud.is_any_modal_open() \
			and not _nearest_portal.is_empty() and best_p_dist < PORTAL_ENTER_DIST:
		_start_portal_subject(_nearest_portal)

	if _aim_active:
		_update_aim_mode(delta)
	elif _started and not _hud.is_any_modal_open() and not _overlay_open:
		if _nearest_station != null:
			_hud.set_interaction_prompt("اضغط E أو «تفاعل» للعب «%s»" % _nearest_station.title_ar)
		elif not _nearest_portal.is_empty():
			_hud.set_interaction_prompt("ادخل فصل «%s» — اقترب من الباب أو اضغط E" % str(_nearest_portal.get("name", "")))
		elif _nearest_teacher != null:
			var subj_part := (" (%s)" % _nearest_teacher.subject_name) if _nearest_teacher.subject_name != "" else ""
			_hud.set_interaction_prompt("اضغط E أو «تفاعل» للتحدث مع %s%s" % [_nearest_teacher.teacher_name, subj_part])
		else:
			_hud.set_interaction_prompt("")
	else:
		_hud.set_interaction_prompt("")

	_refresh_objective()
	_update_player_control()
	_poll_demo_qa_command()
	_update_demo_qa_stats(delta)


func _update_aim_mode(delta: float) -> void:
	if _fire_cooldown > 0.0:
		_fire_cooldown = maxf(0.0, _fire_cooldown - delta)

	# Delayed feedback reveal after golden celebration / gentle splash burst
	if _feedback_delay_timer > 0.0:
		_feedback_delay_timer -= delta
		if _feedback_delay_timer <= 0.0 and not _pending_feedback.is_empty():
			var fb := _pending_feedback
			_pending_feedback = {}
			_player.set_aim_feedback_pose(true)
			_hud.show_aim_feedback(
				bool(fb["correct"]),
				str(fb["correctAnswer"]),
				str(fb["explanation"]),
				int(fb["xpEarned"])
			)

	var can_aim := not _aim_locked and not _graded_for_question and not _hud.is_2d_question_open() and not _hud.is_aim_feedback_visible()
	if can_aim:
		var kx := 0.0
		var ky := 0.0
		if Input.is_action_pressed(&"move_right") or Input.is_physical_key_pressed(KEY_D) or Input.is_physical_key_pressed(KEY_RIGHT):
			kx += 1.0
		if Input.is_action_pressed(&"move_left") or Input.is_physical_key_pressed(KEY_A) or Input.is_physical_key_pressed(KEY_LEFT):
			kx -= 1.0
		if Input.is_action_pressed(&"move_back") or Input.is_physical_key_pressed(KEY_S) or Input.is_physical_key_pressed(KEY_DOWN):
			ky += 1.0
		if Input.is_action_pressed(&"move_forward") or Input.is_physical_key_pressed(KEY_W) or Input.is_physical_key_pressed(KEY_UP):
			ky -= 1.0
		if kx != 0.0 or ky != 0.0:
			var move_v := Vector2(kx, ky).normalized()
			_crosshair_pos = _clamp_crosshair(_crosshair_pos + move_v * KEYBOARD_AIM_SPEED * delta)

	var cam := _player.get_camera()
	_aim.update_aim(cam, _crosshair_pos, delta, can_aim)
	_hud.set_aim_crosshair(_crosshair_pos, _aim.get_hovered_index() >= 0 and can_aim)

	if cam != null:
		var world_pt := _aim.get_aim_world_point(cam, _crosshair_pos)
		_player.set_aim_world_point(world_pt)


func _clamp_crosshair(pos: Vector2) -> Vector2:
	var sz := get_viewport().get_visible_rect().size
	return Vector2(
		clampf(pos.x, 32.0, maxf(32.0, sz.x - 32.0)),
		clampf(pos.y, 84.0, maxf(84.0, sz.y - 44.0))
	)


func _refresh_objective() -> void:
	var in_yard := _player.global_position.x > 12.15
	var next_state := 2 if in_yard else (1 if _answered_classroom_q else 0)
	if next_state == _objective_state:
		return
	_objective_state = next_state
	match next_state:
		0:
			_hud.set_objective("المهمة: ادخل أحد الفصول وجرّب «بلاستر النجوم»!", false)
		1:
			_hud.set_objective("أحسنت! الآن اخرج من باب «ساحة الألعاب» والعب!", true)
		2:
			_hud.set_objective("ساحة الألعاب: اقترب من أي محطة للعب أو اركل الكرة!", true)


func _unhandled_input(event: InputEvent) -> void:
	if not _started or _overlay_open:
		return

	if _aim_active:
		if event is InputEventKey:
			var ek := event as InputEventKey
			if ek.pressed and not ek.echo:
				if ek.physical_keycode == KEY_ESCAPE:
					_on_question_closed()
					get_viewport().set_input_as_handled()
					return
				if not _hud.is_2d_question_open() and not _hud.is_aim_feedback_visible():
					if ek.physical_keycode == KEY_TAB:
						_cycle_tab_target()
						get_viewport().set_input_as_handled()
						return
					elif ek.physical_keycode == KEY_SPACE or ek.physical_keycode == KEY_ENTER or ek.physical_keycode == KEY_KP_ENTER:
						_try_fire_star_blaster()
						get_viewport().set_input_as_handled()
						return
		return

	if event.is_action_pressed(&"ui_cancel"):
		if _hud.is_any_modal_open():
			_audio.play_click()
			_hud.close_question_modal()
			_hud.close_station_modal()
			_hud.close_settings_modal()
			_update_player_control()
	elif event.is_action_pressed(&"interact") or (event is InputEventKey and event.pressed and not event.echo and (event as InputEventKey).physical_keycode == KEY_E):
		if not _hud.is_any_modal_open():
			_try_interact()


func _cycle_tab_target() -> void:
	var count := _aim.get_target_count()
	if count <= 0 or _aim_locked or _graded_for_question:
		return
	_tab_target_idx = (_tab_target_idx + 1) % count
	var pt := _aim.get_target_screen_pos(_player.get_camera(), _tab_target_idx)
	if pt != Vector2.ZERO:
		_crosshair_pos = _clamp_crosshair(pt)
		_hud.set_aim_crosshair(_crosshair_pos, true)


func _try_interact() -> void:
	if _overlay_open or _aim_active:
		return
	if _nearest_station != null:
		_audio.play_click()
		_active_station = _nearest_station
		_hud.show_station_confirm(
			_active_station.title_ar,
			_active_station.desc_ar,
			_active_station.href,
			_active_station.booth_color
		)
		_update_player_control()
		return
	if not _nearest_portal.is_empty():
		_audio.play_click()
		_start_portal_subject(_nearest_portal)
		return
	if _nearest_teacher != null:
		_audio.play_click()
		_active_teacher = _nearest_teacher
		_request_teacher_question()
		return
	for door in _world.doors:
		var d := Vector2(door.global_position.x - _player.global_position.x, door.global_position.z - _player.global_position.z).length()
		if d < 4.4:
			door.force_open()
			return


## Subject portal door: point classroom 1 at the chosen subject (sign, board
## and teacher), walk the player in, and start that subject's questions —
## graded server-side by the existing teacher question flow.
func _start_portal_subject(portal: Dictionary) -> void:
	if _world.teachers.is_empty():
		return
	var room_idx := 0
	_world.set_classroom_subject(room_idx, str(portal.get("id", "")), str(portal.get("name", "")))
	var anchor := _world.get_classroom_aim_anchor(room_idx)
	var stand: Vector3 = anchor["student_stand"]
	_player.velocity = Vector3.ZERO
	_player.position = Vector3(stand.x, 0.05, stand.z + 2.4)
	_player.orbit_yaw = PI
	_player.snap_camera()
	_active_teacher = _world.teachers[room_idx]
	_request_teacher_question()


# ============================================================================
# Star Blaster Aiming & Question Submission Flow (Single Graded Shot)
# ============================================================================

func _enter_aim_mode_with_question(subj_name: String, prompt: String, options: Array) -> void:
	var room_idx := _active_teacher.classroom_index if _active_teacher != null else 0
	_active_aim_anchor = _world.get_classroom_aim_anchor(room_idx)
	_world.update_zone_visibility(float(_active_aim_anchor["center_x"]))

	_aim_active = true
	_aim_locked = false
	_graded_for_question = false
	_submission_in_flight = false
	_fire_cooldown = 0.0
	_tab_target_idx = -1
	_last_tap_target_idx = -1
	_pending_retry_choice = ""
	_pending_retry_hit_idx = -1
	_feedback_delay_timer = 0.0
	_pending_feedback = {}
	_last_aim_result = "none"

	for t in _world.teachers:
		t.set_labels_visible(false)

	_player.enter_aim_mode(_active_aim_anchor)
	_aim.spawn_targets(_active_aim_anchor, options, _player.is_portrait())
	_hud.show_aim_mode(subj_name, prompt)
	_hud.set_aim_firing_locked(false)

	var sz := get_viewport().get_visible_rect().size
	_crosshair_pos = Vector2(sz.x * 0.5, sz.y * 0.48)
	_hud.set_aim_crosshair(_crosshair_pos, false)
	_update_player_control()


func _exit_aim_mode() -> void:
	if not _aim_active:
		return
	_aim_active = false
	_aim_locked = false
	_submission_in_flight = false
	_feedback_delay_timer = 0.0
	_pending_feedback = {}
	_aim.clear_all()
	for t in _world.teachers:
		t.set_labels_visible(true)
	_hud.hide_aim_mode()
	_player.exit_aim_mode()
	_world.update_zone_visibility(_player.global_position.x)
	_update_player_control()


func _on_aim_hovered_changed(idx: int) -> void:
	if _aim_active and idx >= 0 and not _aim_locked and not _graded_for_question:
		_audio.play_aim_tick()


func _on_aim_pointer_moved(pos: Vector2) -> void:
	if not _aim_active or _aim_locked or _graded_for_question:
		return
	_crosshair_pos = _clamp_crosshair(pos)


func _on_aim_pointer_clicked(pos: Vector2) -> void:
	if not _aim_active or _aim_locked or _graded_for_question:
		return
	_crosshair_pos = _clamp_crosshair(pos)
	_try_fire_star_blaster()


func _on_aim_touch_dragged(pos: Vector2, _rel: Vector2) -> void:
	if not _aim_active or _aim_locked or _graded_for_question:
		return
	_crosshair_pos = _clamp_crosshair(pos)


func _on_aim_touch_tapped(pos: Vector2) -> void:
	if not _aim_active or _aim_locked or _graded_for_question:
		return
	_crosshair_pos = _clamp_crosshair(pos)
	var hit_idx := _aim.pick_target_at_screen(_player.get_camera(), _crosshair_pos)
	var now_ms := Time.get_ticks_msec()
	if hit_idx >= 0:
		# Snap cleanly onto the tapped target; double-tap same target within 420ms fires immediately,
		# single tap locks aim cleanly so child can press big «أطلق النجوم» button!
		var snap := _aim.get_target_screen_pos(_player.get_camera(), hit_idx)
		if snap != Vector2.ZERO:
			_crosshair_pos = _clamp_crosshair(snap)
		if hit_idx == _last_tap_target_idx and (now_ms - _last_tap_time_ms) <= 420:
			_last_tap_target_idx = -1
			_try_fire_star_blaster()
		else:
			_last_tap_target_idx = hit_idx
			_last_tap_time_ms = now_ms
			_audio.play_aim_tick()
	else:
		_last_tap_target_idx = -1


func _try_fire_star_blaster() -> void:
	if not _aim_active or _aim_locked or _graded_for_question or _submission_in_flight:
		return
	if _hud.is_2d_question_open() or _hud.is_aim_feedback_visible():
		return
	if _fire_cooldown > 0.0:
		return

	_fire_cooldown = FIRE_COOLDOWN_SEC
	_shots_fired += 1
	_hud.clear_aim_network_error()
	_hud.pulse_crosshair_fire()
	_audio.play_zap()
	_trigger_haptic("22")

	var cam := _player.get_camera()
	var muzzle := _player.get_blaster_muzzle_world_pos()
	var res := _aim.fire_shot(muzzle, cam, _crosshair_pos)
	_player.set_aim_world_point(res["aim_point"])
	_player.trigger_blaster_recoil(0.065)

	# Lock firing immediately if projectile is heading into a target so NO second graded shot can fire mid-flight!
	if bool(res["will_hit_target"]):
		_aim_locked = true
		_hud.set_aim_firing_locked(true)


func _on_aim_projectile_missed(_world_pos: Vector3) -> void:
	_last_aim_result = "miss"
	_audio.play_poof()
	# Miss in empty space: ZERO submission, firing remains open!


func _on_aim_projectile_arrived(hit_idx: int, option_text: String) -> void:
	_audio.play_star_hit()
	_submit_active_answer(option_text, hit_idx, false)


func _on_aim_fallback_pressed() -> void:
	if not _aim_active or _graded_for_question or _submission_in_flight:
		return
	_audio.play_click()
	_hud.show_question_data(_active_subject_name, _active_question_prompt, _active_question_options)


func _on_aim_retry_submit() -> void:
	if _pending_retry_choice == "" or _graded_for_question or _submission_in_flight:
		return
	_audio.play_click()
	_hud.clear_aim_network_error()
	_aim_locked = true
	_hud.set_aim_firing_locked(true)
	_submit_active_answer(_pending_retry_choice, _pending_retry_hit_idx, false)


func _trigger_haptic(pattern_js: String) -> void:
	if not OS.has_feature("web"):
		return
	JavaScriptBridge.eval("if (navigator && navigator.vibrate) { try { navigator.vibrate(%s); } catch (e) {} }" % pattern_js, true)


# ============================================================================
# Game Station & Session / Question API Handlers
# ============================================================================

func _on_station_play_pressed() -> void:
	_audio.play_click()
	if _active_station == null:
		return
	if _api.demo_mode or not _has_live_session:
		_hud.show_station_note(
			"أنت في وضع المعاينة التجريبي (لا توجد جلسة طالب نشطة). عند الدخول من حسابك على study.claimer.cc ستُفتح لعبة «%s» مباشرة هنا داخل إطار وتعود للساحة بضغطة واحدة." % _active_station.title_ar
		)
		return
	if OS.has_feature("web"):
		_hud.close_station_modal()
		_open_web_game_overlay(_active_station.title_ar, _active_station.href, false)
	else:
		OS.shell_open(ApiClient.REMOTE_BASE_URL + _active_station.href)
		_hud.close_station_modal()


func _on_station_fullpage_pressed() -> void:
	_audio.play_click()
	if _active_station == null:
		return
	if _api.demo_mode or not _has_live_session:
		_hud.show_station_note(
			"في وضع المعاينة التجريبي، رابط اللعبة هو %s — عند اللعب من حسابك على study.claimer.cc سيفتح الصفحة الكاملة ويعيدك مباشرة إلى ساحة الألعاب عند الرجوع." % _active_station.href
		)
		return
	if OS.has_feature("web"):
		JavaScriptBridge.eval("window.__rafiqNavigateFullPage(%s);" % JSON.stringify(_active_station.href), true)
	else:
		OS.shell_open(ApiClient.REMOTE_BASE_URL + _active_station.href)


func _on_station_closed() -> void:
	_audio.play_click()
	_hud.close_station_modal()
	_update_player_control()


func _load_session() -> void:
	_api.fetch_session(func(status: int, data: Dictionary) -> void:
		if status == 401:
			_has_live_session = false
			_hud.show_login_modal("")
			return
		if status != 200:
			_has_live_session = false
			_hud.show_toast(str(data.get("error", "تعذّر تحميل بيانات الجلسة")), Color(0.75, 0.25, 0.25), 3.2)
			return
		_has_live_session = not _api.demo_mode
		var student: Dictionary = data.get("student", {}) if typeof(data.get("student")) == TYPE_DICTIONARY else {}
		var s_name := str(student.get("name", "الطالب"))
		var xp_total := int(data.get("xpTotal", 0))
		var xp_today := int(data.get("xpToday", 0))
		var subjects: Array = data.get("subjects", []) if typeof(data.get("subjects")) == TYPE_ARRAY else []
		_hud.update_session(s_name, xp_total, xp_today)
		# Phase 2: the player wears their own appearance/size here too
		var fam: Variant = data.get("family", {})
		if typeof(fam) == TYPE_DICTIONARY:
			var player_data: Variant = (fam as Dictionary).get("player", {})
			if typeof(player_data) == TYPE_DICTIONARY and not (player_data as Dictionary).is_empty():
				_player.apply_student(player_data)
		_world.apply_subjects(subjects)
	)


func _on_login_submitted(username: String, password: String) -> void:
	_api.login_student(username, password, func(status: int, data: Dictionary) -> void:
		if status == 200 and bool(data.get("ok", false)):
			_audio.play_correct()
			_hud.hide_login_modal()
			_load_session()
		else:
			_audio.play_wrong()
			_hud.show_login_modal(str(data.get("error", "اسم المستخدم أو كلمة المرور غير صحيحة")))
	)


func _request_teacher_question() -> void:
	if _active_teacher == null:
		return
	_active_question_id = ""
	_last_chosen_answer = ""
	_graded_for_question = false
	_submission_in_flight = false
	_aim_locked = true
	if not _aim_active:
		_hud.show_question_loading(_active_teacher.subject_name)
	else:
		_aim.clear_all()
		_hud.set_aim_firing_locked(true)

	_api.fetch_question(_active_teacher.subject_id, func(status: int, data: Dictionary) -> void:
		if status == 401:
			_exit_aim_mode()
			_hud.close_question_modal()
			_hud.show_login_modal("انتهت الجلسة، يرجى تسجيل الدخول مجدداً")
			return
		if status != 200:
			_exit_aim_mode()
			_hud.show_question_error(str(data.get("error", "لا توجد أسئلة متاحة في هذه المادة بعد")))
			return
		var q: Dictionary = data.get("question", {}) if typeof(data.get("question")) == TYPE_DICTIONARY else {}
		var subj: Dictionary = data.get("subject", {}) if typeof(data.get("subject")) == TYPE_DICTIONARY else {}
		_active_question_id = str(q.get("questionId", ""))
		_active_question_prompt = str(q.get("prompt", ""))
		_active_question_options = q.get("options", []) if typeof(q.get("options")) == TYPE_ARRAY else []
		_active_subject_name = str(subj.get("name", _active_teacher.subject_name))
		if _active_question_id == "" or _active_question_options.size() < 2:
			_exit_aim_mode()
			_hud.show_question_error("تعذّر عرض السؤال، حاول مرة أخرى")
			return
		_hud.close_question_modal()
		_enter_aim_mode_with_question(_active_subject_name, _active_question_prompt, _active_question_options)
	)


func _on_answer_selected(choice: String) -> void:
	# Accessibility 2D fallback uses the exact same single-submission path!
	_audio.play_click()
	_submit_active_answer(choice, -1, true)


func _submit_active_answer(choice: String, hit_idx: int, from_2d_fallback: bool) -> void:
	if _active_question_id == "" or _graded_for_question or _submission_in_flight:
		return
	_submission_in_flight = true
	_aim_locked = true
	_last_chosen_answer = choice
	_submissions_sent += 1
	_hud.set_aim_firing_locked(true)

	_api.submit_answer(_active_question_id, choice, func(status: int, data: Dictionary) -> void:
		_submission_in_flight = false
		if status == 401:
			_exit_aim_mode()
			_hud.close_question_modal()
			_hud.show_login_modal("انتهت الجلسة، يرجى تسجيل الدخول مجدداً")
			return
		if status != 200:
			# Network/server failure: allow retrying same target without double-grading risk
			_last_aim_result = "error"
			_pending_retry_choice = choice
			_pending_retry_hit_idx = hit_idx
			_aim_locked = false
			if from_2d_fallback:
				_hud.show_question_error(str(data.get("error", "تعذّر إرسال الإجابة، حاول مجدداً")))
			else:
				_hud.show_aim_network_error(str(data.get("error", "تعذّر إرسال الإجابة — أعد المحاولة أو أطلق مجدداً")))
			return

		_graded_for_question = true
		_answered_classroom_q = true
		var correct := bool(data.get("correct", false))
		var correct_ans := str(data.get("correctAnswer", ""))
		var explanation := str(data.get("explanation", ""))
		var xp_earned := int(data.get("xpEarned", 0))
		var xp_total := int(data.get("xpTotal", 0))
		var xp_today := int(data.get("xpToday", 0))
		_last_aim_result = "correct" if correct else "wrong"
		_hud.update_xp(xp_total, xp_today)
		_refresh_objective()

		if from_2d_fallback:
			if correct:
				_audio.play_celebration()
				_trigger_haptic("[30, 40, 60]")
			else:
				_audio.play_splash()
			_hud.show_answer_result(_last_chosen_answer, correct, correct_ans, explanation, xp_earned)
			return

		# 3D Star Blaster reaction + brief beat before feedback panel so child enjoys the celebration/splash!
		if correct:
			_aim.show_correct_reaction(hit_idx)
			_audio.play_celebration()
			_player.trigger_blaster_recoil(0.04)
			_trigger_haptic("[30, 40, 70]")
		else:
			_aim.show_wrong_reaction(hit_idx, correct_ans)
			_audio.play_splash()
			_player.set_aim_feedback_pose(true)
			_trigger_haptic("18")

		_pending_feedback = {
			"correct": correct,
			"correctAnswer": correct_ans,
			"explanation": explanation,
			"xpEarned": xp_earned,
		}
		_feedback_delay_timer = 0.72 if correct else 0.62
	)


func _on_next_question() -> void:
	_audio.play_click()
	_hud.close_question_modal()
	_request_teacher_question()


func _on_question_closed() -> void:
	_audio.play_click()
	if _hud.is_2d_question_open() and _aim_active and not _graded_for_question:
		# Closing 2D fallback returns smoothly to active Aim Mode
		_hud.close_question_modal()
		_hud.set_aim_firing_locked(_aim_locked)
		return
	_hud.close_question_modal()
	_exit_aim_mode()
	_update_player_control()


# ============================================================================
# Web HTML Overlay Iframe & sessionStorage Spawn Bridge (Same-Origin)
# ============================================================================

func _init_game_overlay_bridge() -> void:
	var js := """
	(function() {
		if (window.__rafiqOverlayBridgeReady) return;
		window.__rafiqOverlayBridgeReady = true;
		window.__rafiqOverlayOpen = false;

		window.__rafiqConsumeYardSpawn = function() {
			try {
				if (window.sessionStorage && window.sessionStorage.getItem('rafiq3d-spawn') === 'yard') {
					window.sessionStorage.removeItem('rafiq3d-spawn');
					return 'yard';
				}
			} catch (e) {}
			return '';
		};

		window.__rafiqNavigateFullPage = function(href) {
			try {
				if (window.sessionStorage) {
					window.sessionStorage.setItem('rafiq3d-spawn', 'yard');
				}
			} catch (e) {}
			try {
				(window.top || window).location.href = href;
			} catch (e) {
				window.location.href = href;
			}
		};

		window.__rafiqCloseGameOverlay = function() {
			var existing = document.getElementById('rafiq-game-overlay');
			if (existing && existing.parentNode) {
				existing.parentNode.removeChild(existing);
			}
			window.__rafiqOverlayOpen = false;
			var canvas = document.querySelector('canvas');
			if (canvas && canvas.focus) {
				try { canvas.focus(); } catch (e) {}
			}
		};

		window.__rafiqOpenGameOverlay = function(title, href, isMock) {
			window.__rafiqCloseGameOverlay();
			window.__rafiqOverlayOpen = true;

			var wrap = document.createElement('div');
			wrap.id = 'rafiq-game-overlay';
			wrap.setAttribute('dir', 'rtl');
			wrap.style.cssText = 'position:fixed;inset:0;z-index:99999;display:flex;flex-direction:column;background:#0F2A27;font-family:Cairo,Segoe UI,Tahoma,sans-serif;';

			var header = document.createElement('div');
			header.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:10px 16px;background:linear-gradient(90deg,#0E4C43,#146B5E);border-bottom:3px solid #F2B705;color:#FFFDF8;box-shadow:0 3px 12px rgba(0,0,0,0.28);';

			var titleGroup = document.createElement('div');
			titleGroup.style.cssText = 'display:flex;align-items:center;gap:10px;min-width:0;';

			var titleEl = document.createElement('strong');
			titleEl.textContent = title || 'لعبة رفيق';
			titleEl.style.cssText = 'font-size:19px;font-weight:700;letter-spacing:0;';
			titleGroup.appendChild(titleEl);

			if (isMock) {
				var mockTag = document.createElement('span');
				mockTag.textContent = 'صفحة محاكاة محلية لاختبار الإطار (QA)';
				mockTag.style.cssText = 'font-size:12px;font-weight:700;background:#F2B705;color:#142826;padding:3px 10px;border-radius:999px;';
				titleGroup.appendChild(mockTag);
			}

			var actions = document.createElement('div');
			actions.style.cssText = 'display:flex;align-items:center;gap:8px;';

			var fullBtn = document.createElement('button');
			fullBtn.type = 'button';
			fullBtn.textContent = 'افتح في صفحة كاملة';
			fullBtn.style.cssText = 'cursor:pointer;border:2px solid #F2B705;background:rgba(255,255,255,0.12);color:#FFFDF8;font-family:inherit;font-size:14px;font-weight:700;padding:8px 14px;border-radius:12px;';
			fullBtn.onclick = function() { window.__rafiqNavigateFullPage(href); };

			var backBtn = document.createElement('button');
			backBtn.type = 'button';
			backBtn.textContent = 'ارجع للساحة';
			backBtn.style.cssText = 'cursor:pointer;border:2px solid #143632;background:#F2B705;color:#102422;font-family:inherit;font-size:15px;font-weight:700;padding:8px 16px;border-radius:12px;';
			backBtn.onclick = function() { window.__rafiqCloseGameOverlay(); };

			actions.appendChild(fullBtn);
			actions.appendChild(backBtn);
			header.appendChild(titleGroup);
			header.appendChild(actions);

			var body = document.createElement('div');
			body.style.cssText = 'position:relative;flex:1;background:#FAF6EE;overflow:hidden;';

			var loader = document.createElement('div');
			loader.textContent = 'جاري تحميل اللعبة...';
			loader.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:20px;font-weight:700;color:#146B5E;background:#FAF6EE;z-index:2;';

			var fallback = document.createElement('div');
			fallback.style.cssText = 'position:absolute;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center;background:#FAF6EE;color:#182C2A;z-index:3;';
			var fbMsg = document.createElement('div');
			fbMsg.textContent = 'تعذّر تحميل اللعبة داخل الإطار. يمكنك فتحها في صفحة كاملة أو العودة إلى ساحة الألعاب.';
			fbMsg.style.cssText = 'font-size:18px;font-weight:700;max-width:440px;';
			var fbBtns = document.createElement('div');
			fbBtns.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;justify-content:center;';
			var fbFull = document.createElement('button');
			fbFull.type = 'button';
			fbFull.textContent = 'افتح في صفحة كاملة';
			fbFull.style.cssText = 'cursor:pointer;border:0;background:#146B5E;color:#fff;font-family:inherit;font-size:16px;font-weight:700;padding:10px 18px;border-radius:12px;';
			fbFull.onclick = function() { window.__rafiqNavigateFullPage(href); };
			var fbBack = document.createElement('button');
			fbBack.type = 'button';
			fbBack.textContent = 'ارجع للساحة';
			fbBack.style.cssText = 'cursor:pointer;border:2px solid #146B5E;background:#FFFDF8;color:#146B5E;font-family:inherit;font-size:16px;font-weight:700;padding:10px 18px;border-radius:12px;';
			fbBack.onclick = function() { window.__rafiqCloseGameOverlay(); };
			fbBtns.appendChild(fbFull);
			fbBtns.appendChild(fbBack);
			fallback.appendChild(fbMsg);
			fallback.appendChild(fbBtns);

			var iframe = document.createElement('iframe');
			iframe.src = href;
			iframe.title = title || 'لعبة رفيق';
			iframe.setAttribute('allow', 'autoplay; fullscreen');
			iframe.style.cssText = 'width:100%;height:100%;border:0;display:block;background:#FAF6EE;';

			var settled = false;
			var showFallback = function() {
				if (settled) return;
				settled = true;
				loader.style.display = 'none';
				fallback.style.display = 'flex';
			};

			var timer = window.setTimeout(showFallback, 10000);
			iframe.onload = function() {
				if (settled) return;
				window.clearTimeout(timer);
				loader.style.display = 'none';
				try {
					var doc = iframe.contentDocument;
					if (doc && doc.body && doc.body.innerText && doc.body.innerText.indexOf('404') !== -1 && doc.title.indexOf('Error') !== -1) {
						showFallback();
						return;
					}
				} catch (e) {}
				settled = true;
			};
			iframe.onerror = function() {
				window.clearTimeout(timer);
				showFallback();
			};

			body.appendChild(iframe);
			body.appendChild(loader);
			body.appendChild(fallback);
			wrap.appendChild(header);
			wrap.appendChild(body);
			document.body.appendChild(wrap);
		};

		window.addEventListener('keydown', function(ev) {
			if (ev.key === 'Escape' && window.__rafiqOverlayOpen) {
				window.__rafiqCloseGameOverlay();
			}
		});
	})();
	"""
	JavaScriptBridge.eval(js, true)


func _consume_yard_spawn_flag() -> bool:
	if not OS.has_feature("web"):
		return false
	return str(JavaScriptBridge.eval("window.__rafiqConsumeYardSpawn ? window.__rafiqConsumeYardSpawn() : ''", true)) == "yard"


func _open_web_game_overlay(title: String, href: String, is_mock: bool) -> void:
	if not OS.has_feature("web"):
		return
	_overlay_open = true
	_update_player_control()
	JavaScriptBridge.eval(
		"window.__rafiqOpenGameOverlay(%s, %s, %s);" % [
			JSON.stringify(title),
			JSON.stringify(href),
			"true" if is_mock else "false",
		],
		true
	)


func _poll_overlay_state() -> void:
	if not OS.has_feature("web"):
		return
	var is_open := bool(JavaScriptBridge.eval("Boolean(window.__rafiqOverlayOpen)", true))
	if is_open != _overlay_open:
		_overlay_open = is_open
		if not _overlay_open:
			_audio.play_click()
		_update_player_control()


# ============================================================================
# Demo-Only QA Command & Telemetry Hook (strictly inactive outside ?demo=1)
# ============================================================================

func _setup_demo_qa_hook() -> void:
	if not (_api.demo_mode and OS.has_feature("web")):
		return
	JavaScriptBridge.eval("window.__rafiqReady = true; window.__rafiqQaCmd = ''; window.__rafiqQaStats = {};", true)


func _update_demo_qa_stats(delta: float) -> void:
	if not (_api.demo_mode and OS.has_feature("web")):
		return
	_qa_stats_timer += delta
	if _qa_stats_timer < 0.20:
		return
	_qa_stats_timer = 0.0
	var fps := Engine.get_frames_per_second()
	var draw_calls := int(Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME))
	var objects := int(Performance.get_monitor(Performance.RENDER_TOTAL_OBJECTS_IN_FRAME))
	var primitives := int(Performance.get_monitor(Performance.RENDER_TOTAL_PRIMITIVES_IN_FRAME))
	var vp_sz := get_viewport().get_visible_rect().size

	var mode_str := "start"
	if _started:
		if _aim_active:
			mode_str = "aim_feedback" if _hud.is_aim_feedback_visible() else ("aim_fallback" if _hud.is_2d_question_open() else "aim")
		elif _hud.is_any_modal_open():
			mode_str = "modal"
		else:
			mode_str = "explore"

	var target_pts: Array = []
	if _aim_active:
		var cam := _player.get_camera()
		for i in range(_aim.get_target_count()):
			var sp := _aim.get_target_screen_pos(cam, i)
			target_pts.append({ "x": snappedf(sp.x, 0.1), "y": snappedf(sp.y, 0.1), "text": _aim.get_option_text(i) })

	var fb_pt := _hud.get_aim_fire_button_center()
	var stats := {
		"mode": mode_str,
		"fps": fps,
		"drawCalls": draw_calls,
		"objects": objects,
		"primitives": primitives,
		"quality": _settings.quality,
		"glowEnabled": _world.is_glow_enabled(),
		"shotsFired": _shots_fired,
		"submissionsSent": _submissions_sent,
		"graded": _graded_for_question,
		"lastResult": _last_aim_result,
		"hoveredTarget": _aim.get_hovered_index(),
		"targetCount": _aim.get_target_count(),
		"targetScreenPositions": target_pts,
		"crosshairPos": { "x": snappedf(_crosshair_pos.x, 0.1), "y": snappedf(_crosshair_pos.y, 0.1) },
		"fireButtonPos": { "x": snappedf(fb_pt.x, 0.1), "y": snappedf(fb_pt.y, 0.1) },
		"viewportSize": { "w": snappedf(vp_sz.x, 0.1), "h": snappedf(vp_sz.y, 0.1) },
		"stationCount": _world.stations.size(),
		"portals": _world.subject_portals.map(func(p: Dictionary) -> String: return str(p.get("name", ""))),
		"nearestPortal": str(_nearest_portal.get("name", "")),
		"portalOpenCount": _world.get_open_portal_count(),
		"playerPos": { "x": snappedf(_player.global_position.x, 0.01), "y": snappedf(_player.global_position.y, 0.01), "z": snappedf(_player.global_position.z, 0.01) },
		"teacherSubjects": _world.teachers.map(func(t: TeacherNPC) -> String: return t.subject_name),
		"inYard": _player.global_position.x > 12.15,
		"schoolInteriorVisible": _world.school_interior_visible,
		"yardDetailVisible": _world.yard_detail_visible,
	}
	JavaScriptBridge.eval("window.__rafiqQaStats = %s;" % JSON.stringify(stats), true)


func _poll_demo_qa_command() -> void:
	if not (_api.demo_mode and OS.has_feature("web")):
		return
	var cmd := str(JavaScriptBridge.eval("var c = window.__rafiqQaCmd || ''; window.__rafiqQaCmd = ''; c;", true))
	if cmd == "":
		return
	match cmd:
		"start":
			if not _started:
				_on_start_pressed()
		"portal_first":
			if not _started:
				_on_start_pressed()
			_exit_aim_mode()
			if not _world.subject_portals.is_empty():
				_start_portal_subject(_world.subject_portals[0])
		"portal_last":
			if not _started:
				_on_start_pressed()
			_exit_aim_mode()
			if not _world.subject_portals.is_empty():
				_start_portal_subject(_world.subject_portals[_world.subject_portals.size() - 1])
		"goto_portal_first":
			if not _started:
				_on_start_pressed()
			_exit_aim_mode()
			_hud.close_question_modal()
			_hud.close_station_modal()
			_hud.close_settings_modal()
			if not _world.subject_portals.is_empty():
				var pp: Vector3 = _world.subject_portals[0]["pos"]
				_player.position = Vector3(pp.x, 0.05, pp.z - 1.7)
				_player.velocity = Vector3.ZERO
				_player.set_facing_yaw(0.0)
				_player.set_in_yard(false)
				_player.orbit_yaw = PI
				_player.orbit_pitch = -0.10
				_player.snap_camera()
				_world.update_zone_visibility(_player.position.x)
		"goto_portal_last":
			if not _started:
				_on_start_pressed()
			_exit_aim_mode()
			_hud.close_question_modal()
			_hud.close_station_modal()
			_hud.close_settings_modal()
			if not _world.subject_portals.is_empty():
				var lp: Vector3 = _world.subject_portals[_world.subject_portals.size() - 1]["pos"]
				_player.position = Vector3(lp.x, 0.05, lp.z - 1.7)
				_player.velocity = Vector3.ZERO
				_player.set_facing_yaw(0.0)
				_player.set_in_yard(false)
				_player.orbit_yaw = PI
				_player.orbit_pitch = -0.10
				_player.snap_camera()
				_world.update_zone_visibility(_player.position.x)
		"goto_classroom_door":
			if not _started:
				_on_start_pressed()
			_exit_aim_mode()
			_hud.close_question_modal()
			_hud.close_station_modal()
			_hud.close_settings_modal()
			_player.position = Vector3(-5.0, 0.05, -5.6)
			_player.velocity = Vector3.ZERO
			_player.set_facing_yaw(0.0)
			_player.set_in_yard(false)
			_player.orbit_yaw = PI
			_player.orbit_pitch = -0.10
			_player.snap_camera()
			_world.update_zone_visibility(_player.position.x)
		"set_quality_low":
			_settings.set_quality(SettingsManager.Quality.LOW, false)
		"set_quality_medium":
			_settings.set_quality(SettingsManager.Quality.MEDIUM, false)
		"set_quality_high":
			_settings.set_quality(SettingsManager.Quality.HIGH, false)
		"corridor":
			if not _started:
				_on_start_pressed()
			_exit_aim_mode()
			_hud.close_question_modal()
			_hud.close_station_modal()
			_hud.close_settings_modal()
			_player.position = Vector3(0.0, 0.05, 0.35)
			_player.set_facing_yaw(PI)
			_player.set_in_yard(false)
			_player.orbit_yaw = 0.0
			_player.orbit_pitch = -0.15
			_player.snap_camera()
			_world.update_zone_visibility(_player.position.x)
		"south_wing":
			if not _started:
				_on_start_pressed()
			_exit_aim_mode()
			_hud.close_question_modal()
			_hud.close_station_modal()
			_hud.close_settings_modal()
			_player.position = Vector3(0.0, 0.05, 8.9)
			_player.velocity = Vector3.ZERO
			_player.set_facing_yaw(PI)
			_player.set_in_yard(false)
			_player.orbit_yaw = 0.0
			_player.orbit_pitch = -0.10
			_player.snap_camera()
			_world.update_zone_visibility(_player.position.x)
		"south_board":
			if not _started:
				_on_start_pressed()
			_exit_aim_mode()
			_hud.close_question_modal()
			_hud.close_station_modal()
			_hud.close_settings_modal()
			_player.position = Vector3(0.0, 0.05, 6.2)
			_player.velocity = Vector3.ZERO
			_player.set_facing_yaw(0.0)
			_player.set_in_yard(false)
			_player.orbit_yaw = PI
			_player.orbit_pitch = -0.10
			_player.snap_camera()
			_world.update_zone_visibility(_player.position.x)
		"honor_board":
			if not _started:
				_on_start_pressed()
			_exit_aim_mode()
			_hud.close_question_modal()
			_hud.close_station_modal()
			_hud.close_settings_modal()
			_player.position = Vector3(-8.2, 0.05, 1.6)
			_player.velocity = Vector3.ZERO
			_player.set_facing_yaw(-PI * 0.5)
			_player.set_in_yard(false)
			_player.orbit_yaw = PI * 0.5
			_player.orbit_pitch = -0.10
			_player.snap_camera()
			_world.update_zone_visibility(_player.position.x)
		"corridor_exit":
			if not _started:
				_on_start_pressed()
			_exit_aim_mode()
			_hud.close_question_modal()
			_hud.close_station_modal()
			_player.position = Vector3(7.2, 0.05, 0.85)
			_player.set_facing_yaw(PI * 0.5)
			_player.set_in_yard(false)
			_player.orbit_yaw = -PI * 0.5
			_player.orbit_pitch = -0.14
			_player.snap_camera()
			_world.update_zone_visibility(_player.position.x)
		"threshold":
			if not _started:
				_on_start_pressed()
			_exit_aim_mode()
			_hud.close_question_modal()
			_hud.close_station_modal()
			_hud.close_settings_modal()
			_player.position = Vector3(11.6, 0.05, 0.85)
			_player.set_facing_yaw(PI * 0.5)
			_player.set_in_yard(false)
			_player.orbit_yaw = -PI * 0.5
			_player.orbit_pitch = -0.16
			_player.snap_camera()
			_world.update_zone_visibility(_player.position.x)
		"classroom":
			if not _started:
				_on_start_pressed()
			_exit_aim_mode()
			_hud.close_question_modal()
			_hud.close_station_modal()
			_hud.close_settings_modal()
			_player.position = Vector3(-6.3, 0.05, -7.2)
			_player.set_facing_yaw(PI)
			_player.set_in_yard(false)
			_player.orbit_yaw = 0.0
			_player.orbit_pitch = -0.12
			_player.snap_camera()
			_world.update_zone_visibility(_player.position.x)
			if not _world.doors.is_empty():
				_world.doors[0].force_open()
		"yard":
			if not _started:
				_on_start_pressed()
			_exit_aim_mode()
			_hud.close_question_modal()
			_hud.close_station_modal()
			_hud.close_settings_modal()
			_player.position = Vector3(19.6, 0.05, 6.8)
			_player.set_facing_yaw(2.05)
			_player.set_in_yard(true)
			_player.orbit_yaw = -1.08
			_player.orbit_pitch = -0.22
			_player.snap_camera()
			_world.update_zone_visibility(_player.position.x)
		"yard_station":
			if not _started:
				_on_start_pressed()
			_exit_aim_mode()
			_hud.close_question_modal()
			_hud.close_station_modal()
			_hud.close_settings_modal()
			if _world.stations.size() > 0:
				var st := _world.stations[0]
				_player.position = st.get_interaction_point() + Vector3(0.0, 0.05, 0.45)
				_player.set_facing_yaw(PI)
				_player.set_in_yard(true)
				_player.orbit_yaw = 0.0
				_player.orbit_pitch = -0.16
				_player.snap_camera()
				_world.update_zone_visibility(_player.position.x)
		"open_station_panel":
			if not _started:
				_on_start_pressed()
			if _world.stations.size() > 0:
				_active_station = _world.stations[0]
				_hud.show_station_confirm(
					_active_station.title_ar,
					_active_station.desc_ar,
					_active_station.href,
					_active_station.booth_color
				)
		"open_station_demo_note":
			_on_station_play_pressed()
		"open_overlay_mock":
			if not _started:
				_on_start_pressed()
			_hud.close_station_modal()
			var st_title := _world.stations[0].title_ar if _world.stations.size() > 0 else "صياد الكلمات"
			_open_web_game_overlay(st_title, "/qa-mock-game.html?route=/play/all-words/word-catch", true)
		"close_overlay":
			JavaScriptBridge.eval("window.__rafiqCloseGameOverlay && window.__rafiqCloseGameOverlay();", true)
		"interact", "aim_idle":
			if not _started:
				_on_start_pressed()
			_hud.close_station_modal()
			_hud.close_settings_modal()
			if _world.teachers.size() > 0:
				_active_teacher = _world.teachers[0]
				_request_teacher_question()
				if cmd == "aim_idle":
					call_deferred("_qa_snap_target", 0)
		"aim_snap_0":
			_qa_snap_target(0)
		"aim_snap_1":
			_qa_snap_target(1)
		"aim_snap_miss":
			var sz := get_viewport().get_visible_rect().size
			_crosshair_pos = Vector2(sz.x * 0.14, sz.y * 0.34)
		"aim_fire_correct":
			if not _aim_active or _graded_for_question:
				if not _started:
					_on_start_pressed()
				if _world.teachers.size() > 0:
					_active_teacher = _world.teachers[0]
					_request_teacher_question()
				call_deferred("_qa_fire_index", 0)
			else:
				_qa_fire_index(0)
		"aim_fire_wrong":
			if not _aim_active or _graded_for_question:
				if not _started:
					_on_start_pressed()
				if _world.teachers.size() > 0:
					_active_teacher = _world.teachers[0]
					_request_teacher_question()
				call_deferred("_qa_fire_index", 1)
			else:
				_qa_fire_index(1)
		"aim_miss":
			if _aim_active and not _graded_for_question:
				var sz := get_viewport().get_visible_rect().size
				_crosshair_pos = Vector2(sz.x * 0.14, sz.y * 0.34)
				_fire_cooldown = 0.0
				_try_fire_star_blaster()
		"aim_feedback":
			if _feedback_delay_timer > 0.0:
				_feedback_delay_timer = 0.01
		"aim_fallback":
			_on_aim_fallback_pressed()
		"aim_close":
			_on_question_closed()
		"answer_correct":
			if _active_question_id != "":
				_on_answer_selected("ثاني أكسيد الكربون")
		"kick_ball":
			if _world.soccer_ball:
				_world.soccer_ball.kick_in_direction(Vector2(1.0, 0.12), 10.5)
		"settings":
			_hud.toggle_settings_modal()


func _qa_snap_target(idx: int) -> void:
	if not _aim_active:
		return
	var pt := _aim.get_target_screen_pos(_player.get_camera(), idx)
	if pt != Vector2.ZERO:
		_crosshair_pos = _clamp_crosshair(pt)


func _qa_fire_index(idx: int) -> void:
	if not _aim_active:
		return
	_qa_snap_target(idx)
	_fire_cooldown = 0.0
	_try_fire_star_blaster()


func _is_golden_route() -> bool:
	if OS.has_feature("web"):
		var path := str(JavaScriptBridge.eval("window.location.pathname || ''", true))
		var search := str(JavaScriptBridge.eval("window.location.search || ''", true))
		if path.find("game3d-golden") != -1 or search.find("golden=1") != -1:
			return true
	for arg in OS.get_cmdline_user_args():
		if arg == "--golden" or arg == "golden=1":
			return true
	return false
