extends CanvasLayer
class_name GameHUD

## Complete Arabic RTL HUD built in GDScript using bundled OFL Cairo font:
## - Quality-gated subtle edge vignette overlay
## - Start screen overlay ("مدرسة رفيق 3D" — mentions Star Blaster «بلاستر النجوم», classrooms & games yard)
## - Responsive Top HUD (student name + XP / Demo badge, Settings, Mute, FPS) + Objective hint pill
## - Interaction prompt pill (teachers & 13 game stations)
## - Star Blaster Aim Mode UI (Arabic RTL top question banner, «اختيار باللمس» fallback button,
##   procedural star crosshair reticle, touch drag playfield + big «أطلق النجوم» fire button,
##   network retry banner, encouraging feedback panel with «سؤال آخر» / «إغلاق»)
## - Classic 2D Question modal (accessible via «اختيار باللمس» fallback & loading/error states)
## - Game Station confirm modal, Student Login modal, Quality Settings modal, Touch Controls

signal start_pressed
signal interact_pressed
signal answer_selected(choice: String)
signal next_question_pressed
signal retry_question_pressed
signal question_closed
signal station_play_pressed
signal station_fullpage_pressed
signal station_closed
signal login_submitted(username: String, password: String)
signal quality_selected(q: int)
signal mute_toggled(muted: bool)
signal fps_toggled(enabled: bool)
signal run_toggled(running: bool)
signal joystick_changed(vec: Vector2)
signal camera_dragged(dx: float, dy: float)

# Round 4 Star Blaster Aim Mode signals
signal aim_fire_pressed
signal aim_close_pressed
signal aim_fallback_pressed
signal aim_retry_submit_pressed
signal aim_pointer_moved(pos: Vector2)
signal aim_pointer_clicked(pos: Vector2)
signal aim_touch_tapped(pos: Vector2)
signal aim_touch_dragged(pos: Vector2, rel: Vector2)

const TEAL_DARK := Color(0.06, 0.34, 0.30, 0.96)
const TEAL_MAIN := Color(0.08, 0.48, 0.42, 1.0)
const TEAL_BRIGHT := Color(0.11, 0.62, 0.54, 1.0)
const GOLD := Color(0.95, 0.73, 0.14, 1.0)
const CREAM := Color(0.98, 0.96, 0.92, 0.98)
const INK := Color(0.10, 0.20, 0.20, 1.0)
const MUTED_INK := Color(0.32, 0.42, 0.42, 1.0)
const GREEN_OK := Color(0.11, 0.62, 0.40, 1.0)
const RED_BAD := Color(0.82, 0.26, 0.26, 1.0)
const SKY_SOFT := Color(0.20, 0.56, 0.84, 1.0)

var _font: Font
var _bold_font: Font
var _demo_mode: bool = false

# Screens & overlays
var _vignette_rect: TextureRect
var _root: Control
var _start_overlay: Control
var _top_bar: Control
var _student_lbl: Label
var _xp_lbl: Label
var _fps_lbl: Label
var _mute_btn: Button
var _objective_panel: PanelContainer
var _objective_lbl: Label
var _prompt_panel: PanelContainer
var _prompt_lbl: Label
var _toast_panel: PanelContainer
var _toast_lbl: Label
var _toast_timer: float = 0.0

# Round 4 Star Blaster Aim Mode UI
var _aim_layer: Control
var _aim_playfield: Control
var _aim_crosshair_ctrl: Control
var _aim_banner: PanelContainer
var _aim_subject_lbl: Label
var _aim_demo_badge: PanelContainer
var _aim_prompt_lbl: Label
var _aim_fallback_btn: Button
var _aim_bottom_wrap: VBoxContainer
var _aim_fire_btn: Button
var _aim_hint_panel: PanelContainer
var _aim_hint_lbl: Label
var _aim_error_panel: PanelContainer
var _aim_error_lbl: Label
var _aim_feedback_panel: PanelContainer
var _aim_feedback_title: Label
var _aim_feedback_exp: Label
var _aim_active: bool = false
var _crosshair_pos: Vector2 = Vector2(640.0, 360.0)
var _crosshair_locked: bool = false
var _crosshair_fire_pulse: float = 0.0
var _crosshair_anim_t: float = 0.0
var _aim_touch_id: int = -1
var _aim_touch_start_pos: Vector2 = Vector2.ZERO
var _aim_touch_moved: bool = false

# Classic 2D Question modal (fallback + loading)
var _q_overlay: Control
var _q_card: PanelContainer
var _q_subject_lbl: Label
var _q_demo_badge: PanelContainer
var _q_prompt_lbl: Label
var _q_loading_lbl: Label
var _q_options_box: VBoxContainer
var _q_feedback_panel: PanelContainer
var _q_feedback_title: Label
var _q_feedback_exp: Label
var _q_error_box: VBoxContainer
var _q_error_lbl: Label
var _q_next_btn: Button
var _q_option_buttons: Array[Button] = []

# Game station confirm modal
var _st_overlay: Control
var _st_card: PanelContainer
var _st_badge_panel: PanelContainer
var _st_demo_badge: PanelContainer
var _st_title_lbl: Label
var _st_desc_lbl: Label
var _st_route_lbl: Label
var _st_note_panel: PanelContainer
var _st_note_lbl: Label
var _st_play_btn: Button
var _st_fullpage_btn: Button

# Login modal
var _login_overlay: Control
var _login_user: LineEdit
var _login_pass: LineEdit
var _login_err: Label
var _login_btn: Button

# Settings modal
var _settings_overlay: Control
var _q_preset_btns: Array[Button] = []
var _settings_mute_btn: Button
var _settings_fps_btn: Button
var _settings_touch_btn: Button

# Touch controls
var _touch_layer: Control
var _joystick_ctrl: Control
var _joy_knob_offset: Vector2 = Vector2.ZERO
var _joy_touch_id: int = -1
var _cam_touch_id: int = -1
var _touch_interact_btn: Button
var _touch_run_btn: Button
var _touch_enabled: bool = false
var _touch_manual_override: bool = false
var _run_active: bool = false

# Confetti
var _confetti: CPUParticles2D
var _particles_allowed: bool = true


func setup(font: Font, bold_font: Font, demo_mode: bool) -> void:
	_font = font
	_bold_font = bold_font
	_demo_mode = demo_mode

	_build_vignette()

	_root = Control.new()
	_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.layout_direction = Control.LAYOUT_DIRECTION_RTL
	add_child(_root)

	_build_aim_layer()
	_build_top_bar()
	_build_objective_pill()
	_build_interaction_prompt()
	_build_toast()
	_build_touch_controls()
	_build_confetti()
	_build_question_modal()
	_build_station_modal()
	_build_login_modal()
	_build_settings_modal()
	_build_start_overlay()

	get_viewport().size_changed.connect(_on_viewport_resized)
	_on_viewport_resized()


func _process(delta: float) -> void:
	if _fps_lbl and _fps_lbl.visible:
		_fps_lbl.text = "FPS: %d" % Engine.get_frames_per_second()
	if _toast_timer > 0.0:
		_toast_timer -= delta
		if _toast_timer <= 0.0:
			_toast_panel.visible = false
	if _aim_active and _aim_crosshair_ctrl and _aim_crosshair_ctrl.visible:
		_crosshair_anim_t += delta
		if _crosshair_fire_pulse > 0.0:
			_crosshair_fire_pulse = maxf(0.0, _crosshair_fire_pulse - delta * 4.5)
		_aim_crosshair_ctrl.queue_redraw()


func is_any_modal_open() -> bool:
	return _start_overlay.visible or _q_overlay.visible or _st_overlay.visible or _login_overlay.visible or _settings_overlay.visible or _aim_active


func is_2d_question_open() -> bool:
	return _q_overlay != null and _q_overlay.visible


func is_aim_feedback_visible() -> bool:
	return _aim_feedback_panel != null and _aim_feedback_panel.visible


func hide_start_screen() -> void:
	_start_overlay.visible = false
	_top_bar.visible = true
	_objective_panel.visible = true
	_update_touch_visibility()


func set_objective(text_ar: String, highlight: bool = false) -> void:
	if not _objective_lbl or not _objective_panel:
		return
	_objective_lbl.text = text_ar
	if highlight:
		_objective_panel.add_theme_stylebox_override(&"panel", _pill_style(Color(0.08, 0.44, 0.36, 0.92), GOLD, 2, 16))
		_objective_lbl.add_theme_color_override(&"font_color", Color(1.0, 0.97, 0.84))
	else:
		_objective_panel.add_theme_stylebox_override(&"panel", _pill_style(Color(0.06, 0.28, 0.25, 0.84), Color(0.55, 0.80, 0.74), 1, 16))
		_objective_lbl.add_theme_color_override(&"font_color", Color.WHITE)


func update_session(student_name: String, xp_total: int, xp_today: int) -> void:
	_student_lbl.text = student_name if student_name != "" else "الطالب"
	if _demo_mode:
		_xp_lbl.text = "وضع تجريبي"
	else:
		_xp_lbl.text = "%d XP  |  اليوم: %d" % [xp_total, xp_today]


func update_xp(xp_total: int, xp_today: int) -> void:
	if _demo_mode:
		_xp_lbl.text = "وضع تجريبي"
	else:
		_xp_lbl.text = "%d XP  |  اليوم: %d" % [xp_total, xp_today]


func set_interaction_prompt(prompt_text: String) -> void:
	if prompt_text == "" or is_any_modal_open():
		_prompt_panel.visible = false
		_style_touch_interact(false)
		return
	_prompt_lbl.text = prompt_text
	_prompt_panel.visible = true
	_style_touch_interact(true)


func show_toast(msg: String, bg: Color = TEAL_MAIN, duration: float = 2.6) -> void:
	_toast_lbl.text = msg
	_toast_panel.add_theme_stylebox_override(&"panel", _pill_style(bg, GOLD, 2, 18))
	if _aim_active:
		var sz := get_viewport().get_visible_rect().size
		var compact := sz.x < 760.0 or sz.y > sz.x
		_toast_panel.offset_top = 198.0 if compact else 164.0
		_toast_panel.offset_bottom = 242.0 if compact else 208.0
	else:
		_toast_panel.offset_top = 112.0
		_toast_panel.offset_bottom = 158.0
	_toast_panel.visible = true
	_toast_timer = duration


# ============================================================================
# Round 4 Star Blaster Aim Mode HUD Controls
# ============================================================================

func show_aim_mode(subject_name: String, prompt: String) -> void:
	_aim_active = true
	_q_overlay.visible = false
	_prompt_panel.visible = false
	_objective_panel.visible = false
	_aim_subject_lbl.text = subject_name if subject_name != "" else "سؤال المادة"
	_aim_demo_badge.visible = _demo_mode
	_aim_prompt_lbl.text = prompt
	_aim_error_panel.visible = false
	_aim_feedback_panel.visible = false
	_aim_bottom_wrap.visible = true
	_aim_crosshair_ctrl.visible = true
	_aim_fallback_btn.visible = true
	_aim_layer.visible = true
	_on_viewport_resized()
	_update_touch_visibility()


func hide_aim_mode() -> void:
	_aim_active = false
	_aim_touch_id = -1
	_aim_layer.visible = false
	_aim_feedback_panel.visible = false
	_aim_error_panel.visible = false
	if not _start_overlay.visible:
		_objective_panel.visible = true
	_update_touch_visibility()


func set_aim_crosshair(pos: Vector2, locked_on: bool) -> void:
	_crosshair_pos = pos
	_crosshair_locked = locked_on
	if _aim_crosshair_ctrl:
		_aim_crosshair_ctrl.queue_redraw()


func pulse_crosshair_fire() -> void:
	_crosshair_fire_pulse = 1.0
	if _aim_crosshair_ctrl:
		_aim_crosshair_ctrl.queue_redraw()


func set_aim_firing_locked(locked: bool) -> void:
	if _aim_fire_btn:
		_aim_fire_btn.disabled = locked
	if _aim_crosshair_ctrl:
		_aim_crosshair_ctrl.visible = _aim_active and not locked and not _q_overlay.visible and not _aim_feedback_panel.visible


func show_aim_network_error(msg: String) -> void:
	_aim_error_lbl.text = msg if msg != "" else "تعذّر إرسال الإجابة — أعد المحاولة أو أطلق مجدداً"
	_aim_error_panel.visible = true
	set_aim_firing_locked(false)


func clear_aim_network_error() -> void:
	if _aim_error_panel:
		_aim_error_panel.visible = false


func show_aim_feedback(correct: bool, correct_answer: String, explanation: String, xp_earned: int) -> void:
	_aim_error_panel.visible = false
	_aim_bottom_wrap.visible = false
	_aim_crosshair_ctrl.visible = false
	_aim_fallback_btn.visible = false

	if correct:
		if _demo_mode:
			_aim_feedback_title.text = "أحسنت! إصابة نجمية رائعة! (سؤال تجريبي — بدون نقاط)"
		elif xp_earned > 0:
			_aim_feedback_title.text = "أحسنت! إصابة نجمية رائعة! (+%d XP)" % xp_earned
		else:
			_aim_feedback_title.text = "أحسنت! إصابة نجمية رائعة!"
		_aim_feedback_title.add_theme_color_override(&"font_color", Color(0.06, 0.42, 0.25))
		_aim_feedback_panel.add_theme_stylebox_override(&"panel", _pill_style(Color(0.91, 0.99, 0.94, 0.97), GOLD, 3, 20))
		if _particles_allowed:
			_fire_confetti()
		if not _demo_mode and xp_earned > 0:
			show_toast("+%d XP أحسنت!" % xp_earned, GREEN_OK, 2.8)
	else:
		_aim_feedback_title.text = "محاولة جميلة! الإجابة الصحيحة: %s" % correct_answer
		_aim_feedback_title.add_theme_color_override(&"font_color", Color(0.12, 0.34, 0.56))
		_aim_feedback_panel.add_theme_stylebox_override(&"panel", _pill_style(Color(0.94, 0.97, 1.0, 0.97), SKY_SOFT, 3, 20))

	_aim_feedback_exp.text = explanation
	_aim_feedback_exp.visible = explanation.strip_edges() != ""
	_aim_feedback_panel.visible = true


func get_aim_fire_button_center() -> Vector2:
	if _aim_fire_btn and _aim_fire_btn.visible:
		return _aim_fire_btn.get_global_rect().get_center()
	return Vector2.ZERO


func show_station_confirm(title_ar: String, desc_ar: String, href: String, accent: Color) -> void:
	_st_title_lbl.text = title_ar
	_st_desc_lbl.text = desc_ar
	_st_route_lbl.text = href
	_st_badge_panel.add_theme_stylebox_override(&"panel", _pill_style(accent, accent.darkened(0.2), 1, 12))
	_st_demo_badge.visible = _demo_mode
	_st_note_panel.visible = false
	_st_overlay.visible = true
	_prompt_panel.visible = false
	_update_touch_visibility()


func show_station_note(note_text: String) -> void:
	_st_note_lbl.text = note_text
	_st_note_panel.visible = true


func close_station_modal() -> void:
	_st_overlay.visible = false
	_update_touch_visibility()


func show_login_modal(err_msg: String = "") -> void:
	_login_err.text = err_msg
	_login_err.visible = err_msg != ""
	_login_btn.disabled = false
	_login_btn.text = "دخول"
	_login_overlay.visible = true
	_prompt_panel.visible = false
	_update_touch_visibility()


func hide_login_modal() -> void:
	_login_pass.text = ""
	_login_overlay.visible = false
	_update_touch_visibility()


func show_question_loading(subject_name: String) -> void:
	_q_subject_lbl.text = subject_name if subject_name != "" else "سؤال المادة"
	_q_demo_badge.visible = _demo_mode
	_q_prompt_lbl.visible = false
	_q_options_box.visible = false
	_q_feedback_panel.visible = false
	_q_error_box.visible = false
	_q_next_btn.visible = false
	_q_loading_lbl.visible = true
	_q_overlay.visible = true
	_prompt_panel.visible = false
	_update_touch_visibility()


func show_question_data(subject_name: String, prompt: String, options: Array) -> void:
	_q_subject_lbl.text = subject_name if subject_name != "" else "سؤال المادة"
	_q_demo_badge.visible = _demo_mode
	_q_loading_lbl.visible = false
	_q_error_box.visible = false
	_q_feedback_panel.visible = false
	_q_next_btn.visible = false
	_q_prompt_lbl.text = prompt
	_q_prompt_lbl.visible = true

	for c in _q_options_box.get_children():
		c.queue_free()
	_q_option_buttons.clear()

	for opt_v in options:
		var opt := str(opt_v)
		var btn := _make_button(opt, Color(1.0, 1.0, 1.0), INK, Color(0.76, 0.84, 0.82), 18, 46)
		btn.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		btn.alignment = HORIZONTAL_ALIGNMENT_CENTER
		btn.pressed.connect(func() -> void:
			_lock_options(btn)
			answer_selected.emit(opt)
		)
		_q_options_box.add_child(btn)
		_q_option_buttons.append(btn)

	_q_options_box.visible = true
	_q_overlay.visible = true
	if _aim_crosshair_ctrl:
		_aim_crosshair_ctrl.visible = false
	_update_touch_visibility()


func show_question_error(msg: String) -> void:
	_q_loading_lbl.visible = false
	_q_prompt_lbl.visible = false
	_q_options_box.visible = false
	_q_feedback_panel.visible = false
	_q_next_btn.visible = false
	_q_error_lbl.text = msg if msg != "" else "حدث خطأ أثناء تحميل السؤال"
	_q_error_box.visible = true
	_q_overlay.visible = true
	_update_touch_visibility()


func show_answer_result(
	chosen: String,
	correct: bool,
	correct_answer: String,
	explanation: String,
	xp_earned: int
) -> void:
	for btn in _q_option_buttons:
		btn.disabled = true
		var txt := btn.text.strip_edges()
		if txt == correct_answer.strip_edges():
			_apply_btn_colors(btn, GREEN_OK, Color.WHITE, GREEN_OK.darkened(0.15))
		elif txt == chosen.strip_edges() and not correct:
			_apply_btn_colors(btn, SKY_SOFT, Color.WHITE, SKY_SOFT.darkened(0.15))

	if correct:
		if _demo_mode:
			_q_feedback_title.text = "أحسنت! إجابة صحيحة (سؤال تجريبي — بدون نقاط)"
		elif xp_earned > 0:
			_q_feedback_title.text = "أحسنت! إجابة صحيحة  (+%d XP)" % xp_earned
		else:
			_q_feedback_title.text = "أحسنت! إجابة صحيحة"
		_q_feedback_title.add_theme_color_override(&"font_color", Color(0.06, 0.42, 0.26))
		_q_feedback_panel.add_theme_stylebox_override(&"panel", _pill_style(Color(0.89, 0.98, 0.93), GREEN_OK, 2, 14))
		if _particles_allowed:
			_fire_confetti()
		if not _demo_mode and xp_earned > 0:
			show_toast("+%d XP أحسنت!" % xp_earned, GREEN_OK, 2.8)
	else:
		_q_feedback_title.text = "محاولة جميلة! الإجابة الصحيحة: %s" % correct_answer
		_q_feedback_title.add_theme_color_override(&"font_color", Color(0.12, 0.34, 0.56))
		_q_feedback_panel.add_theme_stylebox_override(&"panel", _pill_style(Color(0.93, 0.97, 1.0), SKY_SOFT, 2, 14))

	_q_feedback_exp.text = explanation
	_q_feedback_exp.visible = explanation.strip_edges() != ""
	_q_feedback_panel.visible = true
	_q_next_btn.visible = true


func close_question_modal() -> void:
	_q_overlay.visible = false
	_update_touch_visibility()


func sync_settings_ui(quality: int, muted: bool, show_fps: bool, particles_enabled: bool, vignette_enabled: bool = true) -> void:
	_particles_allowed = particles_enabled
	if _vignette_rect:
		_vignette_rect.visible = vignette_enabled
	_fps_lbl.visible = show_fps
	_mute_btn.text = "صامت" if muted else "صوت"
	for i in range(_q_preset_btns.size()):
		var active := (i == quality)
		_apply_btn_colors(
			_q_preset_btns[i],
			TEAL_MAIN if active else Color(0.93, 0.95, 0.94),
			Color.WHITE if active else INK,
			TEAL_DARK if active else Color(0.75, 0.82, 0.80)
		)
	_settings_mute_btn.text = "الصوت: مكتوم" if muted else "الصوت: مفعّل"
	_settings_fps_btn.text = "عداد FPS: ظاهر" if show_fps else "عداد FPS: مخفي"
	_settings_touch_btn.text = "أزرار اللمس: ظاهرة" if _touch_enabled else "أزرار اللمس: مخفية"


func toggle_settings_modal() -> void:
	if _start_overlay.visible or _login_overlay.visible:
		return
	_settings_overlay.visible = not _settings_overlay.visible
	_update_touch_visibility()


func close_settings_modal() -> void:
	_settings_overlay.visible = false
	_update_touch_visibility()


func _lock_options(chosen_btn: Button) -> void:
	for b in _q_option_buttons:
		b.disabled = true
	_apply_btn_colors(chosen_btn, Color(0.84, 0.93, 0.91), INK, TEAL_MAIN)


# ============================================================================
# UI Builders
# ============================================================================

func _build_vignette() -> void:
	var img := Image.create(64, 64, false, Image.FORMAT_RGBA8)
	for y in range(64):
		for x in range(64):
			var dx := (float(x) + 0.5) / 32.0 - 1.0
			var dy := (float(y) + 0.5) / 32.0 - 1.0
			var d := sqrt(dx * dx + dy * dy)
			var edge := clampf((d - 0.64) / 0.72, 0.0, 1.0)
			var a := edge * edge * 0.22
			img.set_pixel(x, y, Color(0.03, 0.09, 0.10, a))
	_vignette_rect = TextureRect.new()
	_vignette_rect.texture = ImageTexture.create_from_image(img)
	_vignette_rect.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_vignette_rect.stretch_mode = TextureRect.STRETCH_SCALE
	_vignette_rect.set_anchors_preset(Control.PRESET_FULL_RECT)
	_vignette_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_vignette_rect)


func _build_aim_layer() -> void:
	_aim_layer = Control.new()
	_aim_layer.set_anchors_preset(Control.PRESET_FULL_RECT)
	_aim_layer.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_aim_layer.visible = false
	_root.add_child(_aim_layer)

	# Full-screen playfield catcher underneath buttons/banners so mouse/touch aim works smoothly
	_aim_playfield = Control.new()
	_aim_playfield.set_anchors_preset(Control.PRESET_FULL_RECT)
	_aim_playfield.mouse_filter = Control.MOUSE_FILTER_STOP
	_aim_playfield.gui_input.connect(_on_aim_playfield_input)
	_aim_layer.add_child(_aim_playfield)

	# Procedural Star Reticle Crosshair drawn over 3D targets
	_aim_crosshair_ctrl = Control.new()
	_aim_crosshair_ctrl.set_anchors_preset(Control.PRESET_FULL_RECT)
	_aim_crosshair_ctrl.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_aim_crosshair_ctrl.draw.connect(_draw_aim_crosshair)
	_aim_layer.add_child(_aim_crosshair_ctrl)

	# Top Arabic RTL Question Banner (sits cleanly under top bar)
	_aim_banner = PanelContainer.new()
	_aim_banner.add_theme_stylebox_override(&"panel", _pill_style(Color(0.06, 0.30, 0.27, 0.93), GOLD, 2, 18))
	# Full-width banner with side margins: a long Arabic question wraps inside
	# the screen instead of overflowing/clipping at the edges (the old
	# center-anchored auto-width banner could grow past the viewport).
	_aim_banner.anchor_left = 0.0
	_aim_banner.anchor_right = 1.0
	_aim_banner.anchor_top = 0.0
	_aim_banner.anchor_bottom = 0.0
	_aim_banner.offset_left = 14.0
	_aim_banner.offset_right = -14.0
	_aim_banner.offset_top = 56.0
	_aim_layer.add_child(_aim_banner)

	var bvb := VBoxContainer.new()
	bvb.add_theme_constant_override(&"separation", 6)
	_aim_banner.add_child(bvb)

	var header := HBoxContainer.new()
	header.add_theme_constant_override(&"separation", 8)
	bvb.add_child(header)

	var sp_pill := PanelContainer.new()
	sp_pill.add_theme_stylebox_override(&"panel", _pill_style(TEAL_MAIN, Color(0.45, 0.84, 0.78), 1, 10))
	_aim_subject_lbl = _make_label("العلوم", _bold_font, 14, Color.WHITE)
	sp_pill.add_child(_aim_subject_lbl)
	header.add_child(sp_pill)

	_aim_demo_badge = PanelContainer.new()
	_aim_demo_badge.add_theme_stylebox_override(&"panel", _pill_style(GOLD, Color(0.75, 0.54, 0.06), 1, 10))
	_aim_demo_badge.add_child(_make_label("سؤال تجريبي", _bold_font, 13, INK))
	_aim_demo_badge.visible = false
	header.add_child(_aim_demo_badge)

	var hsp := Control.new()
	hsp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	header.add_child(hsp)

	# Accessibility fallback button («اختيار باللمس») -> opens 2D list for same question
	_aim_fallback_btn = _make_button("اختيار باللمس", Color(0.95, 0.97, 0.96), TEAL_DARK, GOLD, 13, 34)
	_aim_fallback_btn.pressed.connect(func() -> void: aim_fallback_pressed.emit())
	header.add_child(_aim_fallback_btn)

	var close_x := _make_button("×", Color(0.92, 0.90, 0.86), INK, Color(0.72, 0.70, 0.66), 19, 34)
	close_x.custom_minimum_size = Vector2(36, 34)
	close_x.pressed.connect(func() -> void: aim_close_pressed.emit())
	header.add_child(close_x)

	_aim_prompt_lbl = _make_label("", _bold_font, 25, Color.WHITE)
	_aim_prompt_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_aim_prompt_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	bvb.add_child(_aim_prompt_lbl)

	# Network Retry Error Banner inside Aim Mode
	_aim_error_panel = PanelContainer.new()
	_aim_error_panel.add_theme_stylebox_override(&"panel", _pill_style(Color(1.0, 0.94, 0.92, 0.96), RED_BAD, 2, 16))
	_aim_error_panel.anchor_left = 0.5
	_aim_error_panel.anchor_right = 0.5
	_aim_error_panel.anchor_top = 0.5
	_aim_error_panel.anchor_bottom = 0.5
	_aim_error_panel.offset_left = -210
	_aim_error_panel.offset_right = 210
	_aim_error_panel.offset_top = -54
	_aim_error_panel.offset_bottom = 54
	_aim_error_panel.visible = false
	_aim_layer.add_child(_aim_error_panel)

	var evb := VBoxContainer.new()
	evb.add_theme_constant_override(&"separation", 8)
	_aim_error_panel.add_child(evb)
	_aim_error_lbl = _make_label("", _bold_font, 15, RED_BAD)
	_aim_error_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_aim_error_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	evb.add_child(_aim_error_lbl)
	var eretry := _make_button("إعادة الإرسال", TEAL_MAIN, Color.WHITE, TEAL_DARK, 15, 40)
	eretry.pressed.connect(func() -> void: aim_retry_submit_pressed.emit())
	evb.add_child(eretry)

	# Bottom Aim Controls (Big «أطلق النجوم» fire button + concise control hint)
	_aim_bottom_wrap = VBoxContainer.new()
	_aim_bottom_wrap.anchor_left = 0.5
	_aim_bottom_wrap.anchor_right = 0.5
	_aim_bottom_wrap.anchor_top = 1.0
	_aim_bottom_wrap.anchor_bottom = 1.0
	_aim_bottom_wrap.alignment = BoxContainer.ALIGNMENT_END
	_aim_bottom_wrap.add_theme_constant_override(&"separation", 8)
	_aim_bottom_wrap.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_aim_layer.add_child(_aim_bottom_wrap)

	var fire_center := CenterContainer.new()
	fire_center.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_aim_bottom_wrap.add_child(fire_center)

	_aim_fire_btn = _make_button("أطلق النجوم", GOLD, INK, Color(0.98, 0.96, 0.86), 22, 62)
	_aim_fire_btn.custom_minimum_size = Vector2(228, 62)
	_aim_fire_btn.pressed.connect(func() -> void: aim_fire_pressed.emit())
	fire_center.add_child(_aim_fire_btn)

	_aim_hint_panel = PanelContainer.new()
	_aim_hint_panel.add_theme_stylebox_override(&"panel", _pill_style(Color(0.05, 0.22, 0.20, 0.84), Color(0.42, 0.76, 0.70), 1, 14))
	_aim_hint_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_aim_bottom_wrap.add_child(_aim_hint_panel)

	_aim_hint_lbl = _make_label(
		"صوّب بالماوس أو الأسهم واضغط للإطلاق • Tab للتبديل بين الإجابات • Esc للإغلاق",
		_font, 14, Color(0.96, 0.99, 0.98)
	)
	_aim_hint_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_aim_hint_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_aim_hint_panel.add_child(_aim_hint_lbl)

	# Aim Feedback Panel (anchored lower-center so celebrating 3D target remains visible above!)
	_aim_feedback_panel = PanelContainer.new()
	_aim_feedback_panel.add_theme_stylebox_override(&"panel", _pill_style(CREAM, GOLD, 3, 20))
	# Full-width with margins so long explanations wrap on-screen.
	_aim_feedback_panel.anchor_left = 0.0
	_aim_feedback_panel.anchor_right = 1.0
	_aim_feedback_panel.offset_left = 14.0
	_aim_feedback_panel.offset_right = -14.0
	_aim_feedback_panel.anchor_top = 1.0
	_aim_feedback_panel.anchor_bottom = 1.0
	_aim_feedback_panel.visible = false
	_aim_layer.add_child(_aim_feedback_panel)

	var fvb := VBoxContainer.new()
	fvb.add_theme_constant_override(&"separation", 8)
	_aim_feedback_panel.add_child(fvb)

	_aim_feedback_title = _make_label("", _bold_font, 19, INK)
	_aim_feedback_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_aim_feedback_title.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	fvb.add_child(_aim_feedback_title)

	_aim_feedback_exp = _make_label("", _font, 17, INK)
	_aim_feedback_exp.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_aim_feedback_exp.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	fvb.add_child(_aim_feedback_exp)

	var frow := HBoxContainer.new()
	frow.add_theme_constant_override(&"separation", 10)
	frow.alignment = BoxContainer.ALIGNMENT_CENTER
	fvb.add_child(frow)

	var next_b := _make_button("سؤال آخر", TEAL_MAIN, Color.WHITE, TEAL_DARK, 18, 48)
	next_b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	next_b.pressed.connect(func() -> void: next_question_pressed.emit())
	frow.add_child(next_b)

	var close_b := _make_button("إغلاق", Color(0.90, 0.89, 0.86), INK, Color(0.72, 0.72, 0.70), 18, 48)
	close_b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	close_b.pressed.connect(func() -> void: aim_close_pressed.emit())
	frow.add_child(close_b)


func _on_aim_playfield_input(event: InputEvent) -> void:
	if not _aim_active or _q_overlay.visible or _aim_feedback_panel.visible:
		return
	if event is InputEventMouseMotion:
		var mm := event as InputEventMouseMotion
		if mm.device == InputEvent.DEVICE_ID_EMULATION:
			return
		aim_pointer_moved.emit(mm.position)
	elif event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.device == InputEvent.DEVICE_ID_EMULATION:
			return
		if mb.button_index == MOUSE_BUTTON_LEFT and mb.pressed:
			aim_pointer_clicked.emit(mb.position)
	elif event is InputEventScreenTouch:
		var st := event as InputEventScreenTouch
		if st.pressed and _aim_touch_id == -1:
			_aim_touch_id = st.index
			_aim_touch_start_pos = st.position
			_aim_touch_moved = false
			aim_pointer_moved.emit(st.position)
		elif not st.pressed and st.index == _aim_touch_id:
			_aim_touch_id = -1
			if not _aim_touch_moved:
				aim_touch_tapped.emit(st.position)
	elif event is InputEventScreenDrag:
		var sd := event as InputEventScreenDrag
		if sd.index == _aim_touch_id:
			if sd.position.distance_to(_aim_touch_start_pos) > 10.0:
				_aim_touch_moved = true
			aim_touch_dragged.emit(sd.position, sd.relative)


func _draw_aim_crosshair() -> void:
	var c := _crosshair_pos
	var pulse := sin(_crosshair_anim_t * 7.0) * 1.4 if _crosshair_locked else 0.0
	var fire_expand := _crosshair_fire_pulse * 11.0
	var outer_r := (16.0 if _crosshair_locked else 13.5) + pulse + fire_expand
	var ring_col := Color(1.0, 0.86, 0.14, 0.82) if _crosshair_locked else Color(0.95, 0.99, 1.0, 0.72)
	var shadow_col := Color(0.03, 0.12, 0.14, 0.38)

	# Thin translucent contrast ring so answer text inside stays fully readable
	_aim_crosshair_ctrl.draw_arc(c, outer_r, 0.0, TAU, 32, shadow_col, 3.2, true)
	_aim_crosshair_ctrl.draw_arc(c, outer_r, 0.0, TAU, 32, ring_col, 1.8, true)

	# Firing burst ring
	if _crosshair_fire_pulse > 0.05:
		var br := outer_r + (1.0 - _crosshair_fire_pulse) * 22.0
		_aim_crosshair_ctrl.draw_arc(c, br, 0.0, TAU, 24, Color(1.0, 0.90, 0.24, _crosshair_fire_pulse * 0.75), 2.2, true)

	# Tiny center dot (no filled star obscuring option text)
	var dot_r := 2.0 if _crosshair_locked else 1.7
	_aim_crosshair_ctrl.draw_circle(c, dot_r + 1.0, Color(0.03, 0.12, 0.14, 0.45))
	_aim_crosshair_ctrl.draw_circle(c, dot_r, ring_col)

	# 4 delicate external aim ticks (outside the ring so interior stays unobstructed)
	for a_deg in [0.0, 90.0, 180.0, 270.0]:
		var dir := Vector2(cos(deg_to_rad(a_deg)), sin(deg_to_rad(a_deg)))
		var p1 := c + dir * (outer_r + 1.5)
		var p2 := c + dir * (outer_r + 5.5)
		_aim_crosshair_ctrl.draw_line(p1, p2, shadow_col, 2.8, true)
		_aim_crosshair_ctrl.draw_line(p1, p2, ring_col, 1.5, true)


func _build_top_bar() -> void:
	_top_bar = Control.new()
	_top_bar.set_anchors_preset(Control.PRESET_TOP_WIDE)
	_top_bar.custom_minimum_size = Vector2(0, 62)
	_top_bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_top_bar.visible = false
	_root.add_child(_top_bar)

	var margin := MarginContainer.new()
	margin.set_anchors_preset(Control.PRESET_FULL_RECT)
	margin.add_theme_constant_override(&"margin_left", 12)
	margin.add_theme_constant_override(&"margin_right", 12)
	margin.add_theme_constant_override(&"margin_top", 10)
	margin.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_top_bar.add_child(margin)

	var row := HBoxContainer.new()
	row.add_theme_constant_override(&"separation", 8)
	row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	margin.add_child(row)

	var info_panel := PanelContainer.new()
	info_panel.add_theme_stylebox_override(&"panel", _pill_style(TEAL_DARK, GOLD, 2, 16))
	row.add_child(info_panel)

	var info_box := HBoxContainer.new()
	info_box.add_theme_constant_override(&"separation", 10)
	info_panel.add_child(info_box)

	_student_lbl = _make_label("الطالب", _bold_font, 17, Color.WHITE)
	info_box.add_child(_student_lbl)

	var sep := Label.new()
	sep.text = "•"
	sep.add_theme_color_override(&"font_color", GOLD)
	info_box.add_child(sep)

	_xp_lbl = _make_label("وضع تجريبي" if _demo_mode else "0 XP", _bold_font, 16, GOLD)
	info_box.add_child(_xp_lbl)

	var spacer := Control.new()
	spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	spacer.mouse_filter = Control.MOUSE_FILTER_IGNORE
	row.add_child(spacer)

	_fps_lbl = _make_label("FPS: 60", _bold_font, 14, Color.WHITE)
	_fps_lbl.visible = false
	var fps_wrap := PanelContainer.new()
	fps_wrap.add_theme_stylebox_override(&"panel", _pill_style(Color(0.08, 0.14, 0.16, 0.85), Color(0.5, 0.8, 0.7), 1, 12))
	fps_wrap.add_child(_fps_lbl)
	_fps_lbl.visibility_changed.connect(func() -> void: fps_wrap.visible = _fps_lbl.visible)
	fps_wrap.visible = false
	row.add_child(fps_wrap)

	_mute_btn = _make_button("صوت", TEAL_DARK, Color.WHITE, Color(0.35, 0.72, 0.66), 15, 42)
	_mute_btn.custom_minimum_size = Vector2(64, 42)
	_mute_btn.pressed.connect(func() -> void:
		var next_muted := (_mute_btn.text != "صامت")
		mute_toggled.emit(next_muted)
	)
	row.add_child(_mute_btn)

	var gear_btn := _make_button("إعدادات", TEAL_DARK, GOLD, GOLD, 15, 42)
	gear_btn.custom_minimum_size = Vector2(78, 42)
	gear_btn.pressed.connect(toggle_settings_modal)
	row.add_child(gear_btn)


func _build_objective_pill() -> void:
	_objective_panel = PanelContainer.new()
	_objective_panel.add_theme_stylebox_override(&"panel", _pill_style(Color(0.06, 0.28, 0.25, 0.84), Color(0.55, 0.80, 0.74), 1, 16))
	_objective_panel.anchor_left = 0.5
	_objective_panel.anchor_right = 0.5
	_objective_panel.anchor_top = 0.0
	_objective_panel.anchor_bottom = 0.0
	_objective_panel.offset_left = -215
	_objective_panel.offset_right = 215
	_objective_panel.offset_top = 66
	_objective_panel.offset_bottom = 104
	_objective_panel.visible = false
	_objective_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.add_child(_objective_panel)

	_objective_lbl = _make_label("المهمة: ادخل أحد الفصول وأجب عن سؤال المعلم", _bold_font, 15, Color.WHITE)
	_objective_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_objective_lbl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_objective_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_objective_panel.add_child(_objective_lbl)


func _build_interaction_prompt() -> void:
	_prompt_panel = PanelContainer.new()
	_prompt_panel.add_theme_stylebox_override(&"panel", _pill_style(TEAL_DARK, GOLD, 2, 20))
	_prompt_panel.anchor_left = 0.5
	_prompt_panel.anchor_right = 0.5
	_prompt_panel.anchor_top = 1.0
	_prompt_panel.anchor_bottom = 1.0
	_prompt_panel.offset_left = -220
	_prompt_panel.offset_right = 220
	_prompt_panel.offset_top = -108
	_prompt_panel.offset_bottom = -58
	_prompt_panel.visible = false
	_prompt_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.add_child(_prompt_panel)

	_prompt_lbl = _make_label("", _bold_font, 17, Color.WHITE)
	_prompt_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_prompt_lbl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_prompt_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_prompt_panel.add_child(_prompt_lbl)


func _build_toast() -> void:
	_toast_panel = PanelContainer.new()
	_toast_panel.anchor_left = 0.5
	_toast_panel.anchor_right = 0.5
	_toast_panel.anchor_top = 0.0
	_toast_panel.anchor_bottom = 0.0
	_toast_panel.offset_left = -170
	_toast_panel.offset_right = 170
	_toast_panel.offset_top = 112
	_toast_panel.offset_bottom = 158
	_toast_panel.visible = false
	_toast_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.add_child(_toast_panel)

	_toast_lbl = _make_label("", _bold_font, 18, Color.WHITE)
	_toast_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_toast_lbl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_toast_panel.add_child(_toast_lbl)


func _build_start_overlay() -> void:
	_start_overlay = ColorRect.new()
	_start_overlay.set_anchors_preset(Control.PRESET_FULL_RECT)
	_start_overlay.color = Color(0.05, 0.20, 0.18, 0.58)
	_root.add_child(_start_overlay)

	var center := CenterContainer.new()
	center.set_anchors_preset(Control.PRESET_FULL_RECT)
	_start_overlay.add_child(center)

	var card := PanelContainer.new()
	card.name = "StartCard"
	card.add_theme_stylebox_override(&"panel", _pill_style(CREAM, TEAL_MAIN, 3, 24))
	card.custom_minimum_size = Vector2(340, 0)
	center.add_child(card)

	var vb := VBoxContainer.new()
	vb.add_theme_constant_override(&"separation", 14)
	card.add_child(vb)

	var badge_wrap := CenterContainer.new()
	vb.add_child(badge_wrap)
	var badge := PanelContainer.new()
	badge.add_theme_stylebox_override(&"panel", _pill_style(GOLD, TEAL_DARK, 2, 14))
	badge_wrap.add_child(badge)
	var badge_txt := "نسخة تجريبية للمعاينة" if _demo_mode else "رفيق للتعلّم التفاعلي"
	badge.add_child(_make_label(badge_txt, _bold_font, 14, INK))

	var title := _make_label("مدرسة رفيق 3D", _bold_font, 36, TEAL_DARK)
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	vb.add_child(title)

	var sub := _make_label(
		"تجول في المدرسة، صوّب وأطلق النجوم بـ «بلاستر النجوم» على الإجابة الصحيحة في الفصول، ثم استمتع بـ ١٣ لعبة وملعب كرة القدم في ساحة الألعاب",
		_font, 16, MUTED_INK
	)
	sub.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	sub.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	vb.add_child(sub)

	var start_btn := _make_button("ابدأ الاستكشاف", TEAL_MAIN, Color.WHITE, TEAL_DARK, 22, 58)
	start_btn.pressed.connect(func() -> void: start_pressed.emit())
	vb.add_child(start_btn)

	var hint_panel := PanelContainer.new()
	hint_panel.add_theme_stylebox_override(&"panel", _pill_style(Color(0.92, 0.96, 0.94), Color(0.75, 0.86, 0.83), 1, 14))
	vb.add_child(hint_panel)

	var hint_lbl := _make_label(
		"الحركة: WASD أو الأسهم • Shift للجري • E للتفاعل\nبلاستر النجوم: صوّب بالماوس واضغط، أو بالأسهم + مسافة، أو اسحب على الموبايل واضغط «أطلق النجوم»",
		_font, 14, INK
	)
	hint_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	hint_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	hint_panel.add_child(hint_lbl)


func _build_station_modal() -> void:
	_st_overlay = ColorRect.new()
	_st_overlay.set_anchors_preset(Control.PRESET_FULL_RECT)
	_st_overlay.color = Color(0.04, 0.14, 0.13, 0.62)
	_st_overlay.visible = false
	_root.add_child(_st_overlay)

	var center := CenterContainer.new()
	center.set_anchors_preset(Control.PRESET_FULL_RECT)
	_st_overlay.add_child(center)

	_st_card = PanelContainer.new()
	_st_card.add_theme_stylebox_override(&"panel", _pill_style(CREAM, TEAL_MAIN, 3, 22))
	_st_card.custom_minimum_size = Vector2(360, 0)
	center.add_child(_st_card)

	var vb := VBoxContainer.new()
	vb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	vb.add_theme_constant_override(&"separation", 12)
	_st_card.add_child(vb)

	var header := HBoxContainer.new()
	header.add_theme_constant_override(&"separation", 8)
	vb.add_child(header)

	_st_badge_panel = PanelContainer.new()
	_st_badge_panel.add_theme_stylebox_override(&"panel", _pill_style(TEAL_MAIN, TEAL_DARK, 1, 12))
	_st_badge_panel.add_child(_make_label("ساحة الألعاب", _bold_font, 15, Color.WHITE))
	header.add_child(_st_badge_panel)

	_st_demo_badge = PanelContainer.new()
	_st_demo_badge.add_theme_stylebox_override(&"panel", _pill_style(GOLD, Color(0.75, 0.54, 0.06), 1, 12))
	_st_demo_badge.add_child(_make_label("وضع تجريبي", _bold_font, 14, INK))
	_st_demo_badge.visible = false
	header.add_child(_st_demo_badge)

	var hsp := Control.new()
	hsp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	header.add_child(hsp)

	var x_btn := _make_button("×", Color(0.92, 0.90, 0.86), INK, Color(0.75, 0.72, 0.68), 22, 38)
	x_btn.custom_minimum_size = Vector2(40, 38)
	x_btn.pressed.connect(func() -> void: station_closed.emit())
	header.add_child(x_btn)

	_st_title_lbl = _make_label("اسم اللعبة", _bold_font, 28, TEAL_DARK)
	_st_title_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_st_title_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	vb.add_child(_st_title_lbl)

	_st_desc_lbl = _make_label("", _font, 17, INK)
	_st_desc_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_st_desc_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	vb.add_child(_st_desc_lbl)

	_st_route_lbl = _make_label("", _font, 14, MUTED_INK)
	_st_route_lbl.text_direction = Control.TEXT_DIRECTION_LTR
	_st_route_lbl.language = "en"
	_st_route_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	vb.add_child(_st_route_lbl)

	_st_note_panel = PanelContainer.new()
	_st_note_panel.add_theme_stylebox_override(&"panel", _pill_style(Color(1.0, 0.96, 0.84), GOLD, 2, 14))
	_st_note_panel.visible = false
	vb.add_child(_st_note_panel)

	_st_note_lbl = _make_label("", _bold_font, 15, INK)
	_st_note_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_st_note_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_st_note_panel.add_child(_st_note_lbl)

	_st_play_btn = _make_button("العب دلوقتي", TEAL_MAIN, Color.WHITE, TEAL_DARK, 20, 52)
	_st_play_btn.pressed.connect(func() -> void: station_play_pressed.emit())
	vb.add_child(_st_play_btn)

	var sub_row := HBoxContainer.new()
	sub_row.add_theme_constant_override(&"separation", 10)
	vb.add_child(sub_row)

	_st_fullpage_btn = _make_button("افتح في صفحة كاملة", Color(0.92, 0.96, 0.94), TEAL_DARK, TEAL_MAIN, 16, 46)
	_st_fullpage_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_st_fullpage_btn.pressed.connect(func() -> void: station_fullpage_pressed.emit())
	sub_row.add_child(_st_fullpage_btn)

	var cancel_btn := _make_button("إلغاء", Color(0.90, 0.89, 0.86), INK, Color(0.72, 0.72, 0.70), 17, 46)
	cancel_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	cancel_btn.pressed.connect(func() -> void: station_closed.emit())
	sub_row.add_child(cancel_btn)


func _build_question_modal() -> void:
	_q_overlay = ColorRect.new()
	_q_overlay.set_anchors_preset(Control.PRESET_FULL_RECT)
	_q_overlay.color = Color(0.04, 0.14, 0.13, 0.62)
	_q_overlay.visible = false
	_root.add_child(_q_overlay)

	var center := CenterContainer.new()
	center.set_anchors_preset(Control.PRESET_FULL_RECT)
	_q_overlay.add_child(center)

	_q_card = PanelContainer.new()
	_q_card.add_theme_stylebox_override(&"panel", _pill_style(CREAM, TEAL_MAIN, 3, 22))
	_q_card.custom_minimum_size = Vector2(356, 0)
	center.add_child(_q_card)

	var outer_vb := VBoxContainer.new()
	outer_vb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	outer_vb.add_theme_constant_override(&"separation", 10)
	_q_card.add_child(outer_vb)

	var header := HBoxContainer.new()
	header.add_theme_constant_override(&"separation", 8)
	outer_vb.add_child(header)

	var subj_pill := PanelContainer.new()
	subj_pill.add_theme_stylebox_override(&"panel", _pill_style(TEAL_MAIN, TEAL_DARK, 1, 12))
	header.add_child(subj_pill)
	_q_subject_lbl = _make_label("المادة", _bold_font, 16, Color.WHITE)
	subj_pill.add_child(_q_subject_lbl)

	_q_demo_badge = PanelContainer.new()
	_q_demo_badge.add_theme_stylebox_override(&"panel", _pill_style(GOLD, Color(0.75, 0.54, 0.06), 1, 12))
	_q_demo_badge.add_child(_make_label("سؤال تجريبي", _bold_font, 14, INK))
	_q_demo_badge.visible = false
	header.add_child(_q_demo_badge)

	var hsp := Control.new()
	hsp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	header.add_child(hsp)

	var x_btn := _make_button("×", Color(0.92, 0.90, 0.86), INK, Color(0.75, 0.72, 0.68), 22, 38)
	x_btn.custom_minimum_size = Vector2(40, 38)
	x_btn.pressed.connect(func() -> void: question_closed.emit())
	header.add_child(x_btn)

	var body_vb := VBoxContainer.new()
	body_vb.name = "QuestionBody"
	body_vb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	body_vb.add_theme_constant_override(&"separation", 10)
	outer_vb.add_child(body_vb)

	_q_loading_lbl = _make_label("جاري تحميل السؤال...", _bold_font, 20, TEAL_DARK)
	_q_loading_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	body_vb.add_child(_q_loading_lbl)

	_q_prompt_lbl = _make_label("", _bold_font, 22, INK)
	_q_prompt_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_q_prompt_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	body_vb.add_child(_q_prompt_lbl)

	_q_options_box = VBoxContainer.new()
	_q_options_box.add_theme_constant_override(&"separation", 8)
	body_vb.add_child(_q_options_box)

	_q_feedback_panel = PanelContainer.new()
	_q_feedback_panel.visible = false
	body_vb.add_child(_q_feedback_panel)
	var fb_vb := VBoxContainer.new()
	fb_vb.add_theme_constant_override(&"separation", 5)
	_q_feedback_panel.add_child(fb_vb)
	_q_feedback_title = _make_label("", _bold_font, 17, INK)
	_q_feedback_title.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	fb_vb.add_child(_q_feedback_title)
	_q_feedback_exp = _make_label("", _font, 17, INK)
	_q_feedback_exp.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	fb_vb.add_child(_q_feedback_exp)

	_q_error_box = VBoxContainer.new()
	_q_error_box.add_theme_constant_override(&"separation", 10)
	_q_error_box.visible = false
	body_vb.add_child(_q_error_box)
	_q_error_lbl = _make_label("", _bold_font, 17, RED_BAD)
	_q_error_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_q_error_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_q_error_box.add_child(_q_error_lbl)
	var retry_btn := _make_button("إعادة المحاولة", TEAL_MAIN, Color.WHITE, TEAL_DARK, 17, 46)
	retry_btn.pressed.connect(func() -> void: retry_question_pressed.emit())
	_q_error_box.add_child(retry_btn)

	var footer := HBoxContainer.new()
	footer.add_theme_constant_override(&"separation", 10)
	footer.alignment = BoxContainer.ALIGNMENT_CENTER
	outer_vb.add_child(footer)

	_q_next_btn = _make_button("سؤال آخر", TEAL_MAIN, Color.WHITE, TEAL_DARK, 18, 46)
	_q_next_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_q_next_btn.visible = false
	_q_next_btn.pressed.connect(func() -> void: next_question_pressed.emit())
	footer.add_child(_q_next_btn)

	var close_btn := _make_button("إغلاق", Color(0.90, 0.89, 0.86), INK, Color(0.72, 0.72, 0.70), 18, 46)
	close_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	close_btn.pressed.connect(func() -> void: question_closed.emit())
	footer.add_child(close_btn)


func _build_login_modal() -> void:
	_login_overlay = ColorRect.new()
	_login_overlay.set_anchors_preset(Control.PRESET_FULL_RECT)
	_login_overlay.color = Color(0.04, 0.14, 0.13, 0.72)
	_login_overlay.visible = false
	_root.add_child(_login_overlay)

	var center := CenterContainer.new()
	center.set_anchors_preset(Control.PRESET_FULL_RECT)
	_login_overlay.add_child(center)

	var card := PanelContainer.new()
	card.add_theme_stylebox_override(&"panel", _pill_style(CREAM, TEAL_MAIN, 3, 22))
	card.custom_minimum_size = Vector2(340, 0)
	center.add_child(card)

	var vb := VBoxContainer.new()
	vb.add_theme_constant_override(&"separation", 12)
	card.add_child(vb)

	var t := _make_label("تسجيل دخول الطالب", _bold_font, 24, TEAL_DARK)
	t.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	vb.add_child(t)

	var s := _make_label("أدخل اسم المستخدم وكلمة المرور لحفظ نقاطك", _font, 15, MUTED_INK)
	s.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	s.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	vb.add_child(s)

	_login_user = _make_line_edit("اسم المستخدم", false)
	vb.add_child(_login_user)

	_login_pass = _make_line_edit("كلمة المرور", true)
	vb.add_child(_login_pass)

	_login_err = _make_label("", _bold_font, 14, RED_BAD)
	_login_err.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_login_err.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_login_err.visible = false
	vb.add_child(_login_err)

	_login_btn = _make_button("دخول", TEAL_MAIN, Color.WHITE, TEAL_DARK, 19, 50)
	_login_btn.pressed.connect(func() -> void:
		var u := _login_user.text.strip_edges()
		var p := _login_pass.text
		_login_pass.text = ""
		if u == "" or p == "":
			_login_err.text = "أدخل اسم المستخدم وكلمة المرور"
			_login_err.visible = true
			return
		_login_btn.disabled = true
		_login_btn.text = "جاري التحقق..."
		_login_err.visible = false
		login_submitted.emit(u, p)
	)
	vb.add_child(_login_btn)


func _build_settings_modal() -> void:
	_settings_overlay = ColorRect.new()
	_settings_overlay.set_anchors_preset(Control.PRESET_FULL_RECT)
	_settings_overlay.color = Color(0.04, 0.14, 0.13, 0.62)
	_settings_overlay.visible = false
	_root.add_child(_settings_overlay)

	var center := CenterContainer.new()
	center.set_anchors_preset(Control.PRESET_FULL_RECT)
	_settings_overlay.add_child(center)

	var card := PanelContainer.new()
	card.add_theme_stylebox_override(&"panel", _pill_style(CREAM, TEAL_MAIN, 3, 22))
	card.custom_minimum_size = Vector2(340, 0)
	center.add_child(card)

	var vb := VBoxContainer.new()
	vb.add_theme_constant_override(&"separation", 12)
	card.add_child(vb)

	var title := _make_label("الإعدادات وجودة الرسومات", _bold_font, 22, TEAL_DARK)
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	vb.add_child(title)

	var q_lbl := _make_label("مستوى الجودة:", _bold_font, 16, INK)
	vb.add_child(q_lbl)

	var q_row := HBoxContainer.new()
	q_row.add_theme_constant_override(&"separation", 8)
	vb.add_child(q_row)

	var q_names := ["منخفضة", "متوسطة", "عالية"]
	for i in range(3):
		var b := _make_button(q_names[i], Color(0.93, 0.95, 0.94), INK, Color(0.75, 0.82, 0.80), 16, 46)
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var idx := i
		b.pressed.connect(func() -> void: quality_selected.emit(idx))
		q_row.add_child(b)
		_q_preset_btns.append(b)

	_settings_mute_btn = _make_button("الصوت: مفعّل", Color(0.93, 0.95, 0.94), INK, Color(0.75, 0.82, 0.80), 16, 46)
	_settings_mute_btn.pressed.connect(func() -> void:
		var next_muted := _settings_mute_btn.text.find("مفعّل") != -1
		mute_toggled.emit(next_muted)
	)
	vb.add_child(_settings_mute_btn)

	_settings_fps_btn = _make_button("عداد FPS: مخفي", Color(0.93, 0.95, 0.94), INK, Color(0.75, 0.82, 0.80), 16, 46)
	_settings_fps_btn.pressed.connect(func() -> void:
		var next_fps := _settings_fps_btn.text.find("مخفي") != -1
		fps_toggled.emit(next_fps)
	)
	vb.add_child(_settings_fps_btn)

	_settings_touch_btn = _make_button("أزرار اللمس: مخفية", Color(0.93, 0.95, 0.94), INK, Color(0.75, 0.82, 0.80), 16, 46)
	_settings_touch_btn.pressed.connect(func() -> void:
		_touch_manual_override = true
		_touch_enabled = not _touch_enabled
		_settings_touch_btn.text = "أزرار اللمس: ظاهرة" if _touch_enabled else "أزرار اللمس: مخفية"
		_update_touch_visibility()
	)
	vb.add_child(_settings_touch_btn)

	var close_btn := _make_button("إغلاق", TEAL_MAIN, Color.WHITE, TEAL_DARK, 18, 48)
	close_btn.pressed.connect(close_settings_modal)
	vb.add_child(close_btn)


func _build_touch_controls() -> void:
	_touch_layer = Control.new()
	_touch_layer.set_anchors_preset(Control.PRESET_FULL_RECT)
	_touch_layer.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_touch_layer.layout_direction = Control.LAYOUT_DIRECTION_LTR
	_touch_layer.visible = false
	_root.add_child(_touch_layer)

	_joystick_ctrl = Control.new()
	_joystick_ctrl.anchor_left = 0.0
	_joystick_ctrl.anchor_right = 0.0
	_joystick_ctrl.anchor_top = 1.0
	_joystick_ctrl.anchor_bottom = 1.0
	_joystick_ctrl.offset_left = 20
	_joystick_ctrl.offset_right = 156
	_joystick_ctrl.offset_top = -168
	_joystick_ctrl.offset_bottom = -32
	_joystick_ctrl.mouse_filter = Control.MOUSE_FILTER_STOP
	_joystick_ctrl.draw.connect(_draw_joystick)
	_joystick_ctrl.gui_input.connect(_on_joystick_input)
	_touch_layer.add_child(_joystick_ctrl)

	var right_box := VBoxContainer.new()
	right_box.anchor_left = 1.0
	right_box.anchor_right = 1.0
	right_box.anchor_top = 1.0
	right_box.anchor_bottom = 1.0
	right_box.offset_left = -126
	right_box.offset_right = -18
	right_box.offset_top = -176
	right_box.offset_bottom = -28
	right_box.add_theme_constant_override(&"separation", 12)
	_touch_layer.add_child(right_box)

	_touch_interact_btn = _make_button("تفاعل", TEAL_MAIN, Color.WHITE, GOLD, 19, 64)
	_touch_interact_btn.pressed.connect(func() -> void: interact_pressed.emit())
	right_box.add_child(_touch_interact_btn)

	_touch_run_btn = _make_button("جري", TEAL_DARK, Color.WHITE, Color(0.5, 0.78, 0.72), 18, 56)
	_touch_run_btn.pressed.connect(func() -> void:
		_run_active = not _run_active
		_apply_btn_colors(
			_touch_run_btn,
			GOLD if _run_active else TEAL_DARK,
			INK if _run_active else Color.WHITE,
			TEAL_DARK if _run_active else Color(0.5, 0.78, 0.72)
		)
		run_toggled.emit(_run_active)
	)
	right_box.add_child(_touch_run_btn)


func _style_touch_interact(highlighted: bool) -> void:
	if not _touch_interact_btn:
		return
	if highlighted:
		_apply_btn_colors(_touch_interact_btn, GOLD, INK, TEAL_DARK)
	else:
		_apply_btn_colors(_touch_interact_btn, TEAL_MAIN, Color.WHITE, GOLD)


func _draw_joystick() -> void:
	var c := _joystick_ctrl.size * 0.5
	var r := minf(c.x, c.y) - 6.0
	_joystick_ctrl.draw_circle(c, r, Color(0.06, 0.28, 0.25, 0.45))
	_joystick_ctrl.draw_arc(c, r, 0.0, TAU, 36, Color(0.95, 0.76, 0.22, 0.85), 3.0, true)
	_joystick_ctrl.draw_circle(c + _joy_knob_offset, r * 0.40, Color(0.11, 0.62, 0.54, 0.92))
	_joystick_ctrl.draw_arc(c + _joy_knob_offset, r * 0.40, 0.0, TAU, 24, Color.WHITE, 2.0, true)


func _on_joystick_input(event: InputEvent) -> void:
	var c := _joystick_ctrl.size * 0.5
	var max_r := minf(c.x, c.y) - 18.0
	if event is InputEventScreenTouch:
		var st := event as InputEventScreenTouch
		if st.pressed and _joy_touch_id == -1:
			_joy_touch_id = st.index
			_update_joy_vec(st.position - c, max_r)
		elif not st.pressed and st.index == _joy_touch_id:
			_joy_touch_id = -1
			_reset_joystick()
	elif event is InputEventScreenDrag:
		var sd := event as InputEventScreenDrag
		if sd.index == _joy_touch_id:
			_update_joy_vec(sd.position - c, max_r)
	elif event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_LEFT:
			if mb.pressed:
				_joy_touch_id = 999
				_update_joy_vec(mb.position - c, max_r)
			else:
				_joy_touch_id = -1
				_reset_joystick()
	elif event is InputEventMouseMotion and _joy_touch_id == 999:
		var mm := event as InputEventMouseMotion
		_update_joy_vec(mm.position - c, max_r)


func _update_joy_vec(delta: Vector2, max_r: float) -> void:
	var clamped := delta.limit_length(max_r)
	_joy_knob_offset = clamped
	_joystick_ctrl.queue_redraw()
	joystick_changed.emit(clamped / maxf(max_r, 1.0))


func _reset_joystick() -> void:
	_joy_knob_offset = Vector2.ZERO
	_joystick_ctrl.queue_redraw()
	joystick_changed.emit(Vector2.ZERO)


func _unhandled_input(event: InputEvent) -> void:
	if is_any_modal_open():
		_cam_touch_id = -1
		return
	var vp_w := get_viewport().get_visible_rect().size.x
	if event is InputEventScreenTouch:
		var st := event as InputEventScreenTouch
		if st.pressed and st.index != _joy_touch_id and st.position.x >= vp_w * 0.42:
			_cam_touch_id = st.index
		elif not st.pressed and st.index == _cam_touch_id:
			_cam_touch_id = -1
	elif event is InputEventScreenDrag:
		var sd := event as InputEventScreenDrag
		if sd.index == _cam_touch_id:
			camera_dragged.emit(sd.relative.x, sd.relative.y)


func _build_confetti() -> void:
	_confetti = CPUParticles2D.new()
	_confetti.emitting = false
	_confetti.one_shot = true
	_confetti.amount = 52
	_confetti.lifetime = 1.7
	_confetti.explosiveness = 0.88
	_confetti.direction = Vector2(0.0, 1.0)
	_confetti.spread = 76.0
	_confetti.gravity = Vector2(0.0, 340.0)
	_confetti.initial_velocity_min = 180.0
	_confetti.initial_velocity_max = 400.0
	_confetti.scale_amount_min = 6.0
	_confetti.scale_amount_max = 12.0
	var grad := Gradient.new()
	grad.set_color(0, GOLD)
	grad.add_point(0.35, TEAL_BRIGHT)
	grad.add_point(0.7, Color(0.95, 0.42, 0.34))
	grad.set_color(1, Color(0.30, 0.82, 0.54))
	_confetti.color_initial_ramp = grad
	add_child(_confetti)


func _fire_confetti() -> void:
	var sz := get_viewport().get_visible_rect().size
	_confetti.position = Vector2(sz.x * 0.5, sz.y * 0.24)
	_confetti.restart()
	_confetti.emitting = true


func _on_viewport_resized() -> void:
	var win := get_window()
	if win:
		var win_sz := Vector2(win.size)
		if win_sz.x > 0.0 and win_sz.y > 0.0:
			var portrait := win_sz.y > win_sz.x
			if portrait:
				var base_scale := minf(win_sz.x / 1280.0, win_sz.y / 720.0)
				var desired_scale := win_sz.x / 460.0
				win.content_scale_factor = clampf(desired_scale / maxf(base_scale, 0.01), 1.0, 3.0)
			else:
				win.content_scale_factor = 1.0

	var sz := get_viewport().get_visible_rect().size
	var compact := sz.x < 760.0 or sz.y > sz.x
	if not _touch_manual_override:
		_touch_enabled = DisplayServer.is_touchscreen_available() or compact
	_update_touch_visibility()

	if _q_card:
		var target_w := clampf(sz.x - 28.0, 320.0, 620.0)
		_q_card.custom_minimum_size = Vector2(target_w, 0.0)

	if _st_card:
		var st_w := clampf(sz.x - 28.0, 320.0, 520.0)
		_st_card.custom_minimum_size = Vector2(st_w, 0.0)

	var start_card := _start_overlay.find_child("StartCard", true, false) as PanelContainer
	if start_card:
		start_card.custom_minimum_size = Vector2(clampf(sz.x - 28.0, 320.0, 540.0), 0.0)

	if _objective_panel:
		var ow := minf(sz.x - 24.0, 440.0)
		_objective_panel.offset_left = -ow * 0.5
		_objective_panel.offset_right = ow * 0.5
		_objective_panel.offset_top = 74.0 if compact else 64.0
		_objective_panel.offset_bottom = 122.0 if compact else 104.0

	if _prompt_panel:
		var pw := minf(sz.x - 28.0, 440.0)
		_prompt_panel.offset_left = -pw * 0.5
		_prompt_panel.offset_right = pw * 0.5
		_prompt_panel.offset_top = -252.0 if (_touch_enabled and compact) else -92.0
		_prompt_panel.offset_bottom = -196.0 if (_touch_enabled and compact) else -44.0

	# Responsive Aim Mode layout (clean on Desktop 1280x720 AND Mobile Portrait 390x844)
	if _aim_banner:
		var bw := clampf(sz.x - 24.0, 340.0, 740.0)
		_aim_banner.offset_left = -bw * 0.5
		_aim_banner.offset_right = bw * 0.5
		_aim_banner.offset_top = 66.0 if compact else 58.0
		_aim_banner.offset_bottom = 190.0 if compact else 156.0
		_aim_prompt_lbl.add_theme_font_size_override(&"font_size", 17 if compact else 20)

	if _aim_bottom_wrap:
		var btw := clampf(sz.x - 28.0, 340.0, 660.0)
		_aim_bottom_wrap.offset_left = -btw * 0.5
		_aim_bottom_wrap.offset_right = btw * 0.5
		_aim_bottom_wrap.offset_top = -146.0 if (_touch_enabled or compact) else -74.0
		_aim_bottom_wrap.offset_bottom = -18.0
		_aim_fire_btn.visible = _touch_enabled or compact
		if _touch_enabled or compact:
			_aim_hint_lbl.text = "اسحب للتصويب أو اضغط على الإجابة ثم «أطلق النجوم»"
		else:
			_aim_hint_lbl.text = "حرّك الماوس أو الأسهم للتصويب • اضغط أو مسافة للإطلاق • Tab للتبديل • Esc للإغلاق"

	if _aim_feedback_panel:
		var fw := clampf(sz.x - 28.0, 340.0, 620.0)
		_aim_feedback_panel.offset_left = -fw * 0.5
		_aim_feedback_panel.offset_right = fw * 0.5
		_aim_feedback_panel.offset_top = -215.0 if compact else -182.0
		_aim_feedback_panel.offset_bottom = -18.0


func _update_touch_visibility() -> void:
	if _touch_layer:
		_touch_layer.visible = _touch_enabled and not is_any_modal_open()


func _make_label(txt: String, fnt: Font, size: int, col: Color) -> Label:
	var l := Label.new()
	l.text = txt
	l.add_theme_font_override(&"font", fnt)
	l.add_theme_font_size_override(&"font_size", size)
	l.add_theme_color_override(&"font_color", col)
	l.text_direction = Control.TEXT_DIRECTION_RTL
	l.language = "ar"
	return l


func _make_button(txt: String, bg: Color, fg: Color, border: Color, size: int, min_h: int) -> Button:
	var b := Button.new()
	b.text = txt
	b.custom_minimum_size = Vector2(0, min_h)
	b.add_theme_font_override(&"font", _bold_font)
	b.add_theme_font_size_override(&"font_size", size)
	b.text_direction = Control.TEXT_DIRECTION_RTL
	b.language = "ar"
	b.focus_mode = Control.FOCUS_NONE
	_apply_btn_colors(b, bg, fg, border)
	return b


func _apply_btn_colors(b: Button, bg: Color, fg: Color, border: Color) -> void:
	b.add_theme_color_override(&"font_color", fg)
	b.add_theme_color_override(&"font_hover_color", fg)
	b.add_theme_color_override(&"font_pressed_color", fg)
	b.add_theme_color_override(&"font_disabled_color", fg.lerp(Color(0.6, 0.6, 0.6), 0.25))
	b.add_theme_stylebox_override(&"normal", _pill_style(bg, border, 2, 14))
	b.add_theme_stylebox_override(&"hover", _pill_style(bg.lightened(0.08), border, 2, 14))
	b.add_theme_stylebox_override(&"pressed", _pill_style(bg.darkened(0.08), border, 2, 14))
	b.add_theme_stylebox_override(&"disabled", _pill_style(bg, border, 2, 14))


func _make_line_edit(placeholder: String, is_secret: bool) -> LineEdit:
	var le := LineEdit.new()
	le.placeholder_text = placeholder
	le.secret = is_secret
	le.custom_minimum_size = Vector2(0, 48)
	le.add_theme_font_override(&"font", _font)
	le.add_theme_font_size_override(&"font_size", 18)
	le.add_theme_color_override(&"font_color", INK)
	le.add_theme_color_override(&"font_placeholder_color", MUTED_INK)
	le.add_theme_stylebox_override(&"normal", _pill_style(Color.WHITE, Color(0.72, 0.80, 0.78), 2, 12))
	le.add_theme_stylebox_override(&"focus", _pill_style(Color.WHITE, TEAL_MAIN, 2, 12))
	le.text_direction = Control.TEXT_DIRECTION_RTL
	le.alignment = HORIZONTAL_ALIGNMENT_RIGHT
	return le


func _pill_style(bg: Color, border: Color, border_w: int, radius: int) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border
	sb.set_border_width_all(border_w)
	sb.set_corner_radius_all(radius)
	sb.content_margin_left = 14
	sb.content_margin_right = 14
	sb.content_margin_top = 8
	sb.content_margin_bottom = 8
	return sb
