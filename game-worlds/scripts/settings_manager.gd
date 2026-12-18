extends Node
class_name SettingsManager

## Persists graphics quality (Low / Medium / High), sound mute, and FPS counter toggle.
## Controls viewport MSAA/3D scale, DirectionalLight3D soft shadows, Environment HDR/glow,
## and quality-gated visual detail (light shafts, halos, yard grass/flowers, vignette).
## Automatically steps down to Low if FPS stays below 25 for 4 continuous seconds after warmup.

signal settings_changed
signal auto_low_triggered

enum Quality { LOW = 0, MEDIUM = 1, HIGH = 2 }

const CFG_PATH := "user://settings.cfg"

var quality: int = Quality.MEDIUM
var muted: bool = false
var show_fps: bool = false
var particles_enabled: bool = true
var vignette_enabled: bool = true

var _sun_light: DirectionalLight3D = null
## game-worlds adaptation: the world root is any Node that optionally
## implements apply_quality_visuals(quality) (game3d used WorldBuilder).
var _world: Node = null
var _warmup_sec: float = 0.0
var _low_fps_sec: float = 0.0
var _auto_low_done: bool = false


func setup(sun_light: DirectionalLight3D, world: Node = null) -> void:
	_sun_light = sun_light
	_world = world
	load_settings()
	apply_quality()


func load_settings() -> void:
	var cfg := ConfigFile.new()
	if cfg.load(CFG_PATH) == OK:
		quality = clampi(int(cfg.get_value("graphics", "quality", Quality.MEDIUM)), Quality.LOW, Quality.HIGH)
		muted = bool(cfg.get_value("audio", "muted", false))
		show_fps = bool(cfg.get_value("debug", "show_fps", false))
	else:
		quality = Quality.MEDIUM
		muted = false
		show_fps = false


func save_settings() -> void:
	var cfg := ConfigFile.new()
	cfg.set_value("graphics", "quality", quality)
	cfg.set_value("audio", "muted", muted)
	cfg.set_value("debug", "show_fps", show_fps)
	cfg.save(CFG_PATH)


func set_quality(q: int, persist: bool = true) -> void:
	quality = clampi(q, Quality.LOW, Quality.HIGH)
	apply_quality()
	if persist:
		save_settings()
	settings_changed.emit()


func set_muted(value: bool) -> void:
	muted = value
	save_settings()
	settings_changed.emit()


func set_show_fps(value: bool) -> void:
	show_fps = value
	save_settings()
	settings_changed.emit()


func apply_quality() -> void:
	var vp := get_viewport()
	match quality:
		Quality.LOW:
			particles_enabled = false
			vignette_enabled = false
			if vp:
				vp.msaa_3d = Viewport.MSAA_DISABLED
				vp.scaling_3d_scale = 0.72
			if _sun_light:
				_sun_light.shadow_enabled = false
		Quality.MEDIUM:
			particles_enabled = true
			vignette_enabled = true
			if vp:
				vp.msaa_3d = Viewport.MSAA_2X
				vp.scaling_3d_scale = 0.88
			if _sun_light:
				_sun_light.shadow_enabled = true
				_sun_light.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
				_sun_light.shadow_blur = 1.45
		Quality.HIGH:
			particles_enabled = true
			vignette_enabled = true
			if vp:
				vp.msaa_3d = Viewport.MSAA_4X
				vp.scaling_3d_scale = 1.0
			if _sun_light:
				_sun_light.shadow_enabled = true
				_sun_light.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS
				_sun_light.shadow_blur = 2.15

	if _world and _world.has_method("apply_quality_visuals"):
		_world.call("apply_quality_visuals", quality)


func _process(delta: float) -> void:
	if _auto_low_done or quality == Quality.LOW:
		return
	_warmup_sec += delta
	if _warmup_sec < 6.0:
		return
	var fps := Engine.get_frames_per_second()
	if fps > 0 and fps < 25:
		_low_fps_sec += delta
		if _low_fps_sec >= 4.0:
			_auto_low_done = true
			set_quality(Quality.LOW, true)
			auto_low_triggered.emit()
	else:
		_low_fps_sec = maxf(0.0, _low_fps_sec - delta * 1.5)
