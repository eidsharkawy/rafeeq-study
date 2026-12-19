extends Node
class_name AudioSynth

## Procedural zero-asset sound synthesizer using in-memory AudioStreamWAV buffers.
## Reliable on single-threaded Godot 4 Web exports without external audio files.
## Round 4 adds Star Blaster aiming & impact sounds (aim tick, zap, miss poof,
## star hit chime, gentle water splash, joyous golden celebration) — all muted via mute toggle.

const MIX_RATE := 22050

var muted: bool = false
var _unlocked: bool = false
var _streams: Dictionary = {}
var _players: Array[AudioStreamPlayer] = []
var _next_player: int = 0


func _ready() -> void:
	for i in range(6):
		var p := AudioStreamPlayer.new()
		p.bus = &"Master"
		add_child(p)
		_players.append(p)
	_build_streams()


func unlock() -> void:
	_unlocked = true
	if not muted:
		play_click()


func set_muted(value: bool) -> void:
	muted = value


func play_click() -> void:
	_play(&"click", -10.0)


func play_door() -> void:
	_play(&"door", -11.0)


func play_correct() -> void:
	_play(&"correct", -7.0)


func play_wrong() -> void:
	_play(&"wrong", -9.0)


func play_step() -> void:
	_play(&"step", -20.0)


func play_kick() -> void:
	_play(&"kick", -8.0)


func play_aim_tick() -> void:
	_play(&"aim_tick", -16.0)


func play_zap() -> void:
	_play(&"zap", -7.5)


func play_poof() -> void:
	_play(&"poof", -11.0)


func play_star_hit() -> void:
	_play(&"star_hit", -8.0)


func play_splash() -> void:
	_play(&"splash", -8.5)


func play_celebration() -> void:
	_play(&"celebration", -6.0)


func _play(key: StringName, volume_db: float) -> void:
	if muted or not _unlocked:
		return
	var stream: AudioStreamWAV = _streams.get(key, null)
	if stream == null or _players.is_empty():
		return
	var p: AudioStreamPlayer = _players[_next_player]
	_next_player = (_next_player + 1) % _players.size()
	p.stream = stream
	p.volume_db = volume_db
	p.play()


func _build_streams() -> void:
	_streams[&"click"] = _make_sweep(540.0, 740.0, 0.065, 0.45)
	_streams[&"door"] = _make_notes([330.0, 440.0], 0.085, 0.38)
	_streams[&"correct"] = _make_notes([523.25, 659.25, 783.99, 1046.5], 0.095, 0.46)
	_streams[&"wrong"] = _make_notes([311.13, 233.08], 0.13, 0.40)
	_streams[&"step"] = _make_step(0.048, 0.35)
	_streams[&"kick"] = _make_sweep(210.0, 82.0, 0.09, 0.55)
	# Round 4 Star Blaster procedural sounds (playful, sparkly, kind — zero harshness)
	_streams[&"aim_tick"] = _make_sweep(880.0, 1120.0, 0.038, 0.28)
	_streams[&"zap"] = _make_sparkle_zap(0.145, 0.48)
	_streams[&"poof"] = _make_sweep(680.0, 420.0, 0.095, 0.32)
	_streams[&"star_hit"] = _make_notes([783.99, 1046.5], 0.065, 0.44)
	_streams[&"splash"] = _make_gentle_splash(0.24, 0.40)
	_streams[&"celebration"] = _make_notes([523.25, 659.25, 783.99, 1046.5, 1318.5], 0.088, 0.48)


func _make_sparkle_zap(duration: float, amp: float) -> AudioStreamWAV:
	var count := int(MIX_RATE * duration)
	var data := PackedByteArray()
	data.resize(count * 2)
	var phase := 0.0
	var phase2 := 0.0
	for i in range(count):
		var t := float(i) / float(max(count - 1, 1))
		var freq := lerpf(580.0, 1380.0, pow(t, 0.65)) if t < 0.35 else lerpf(1380.0, 720.0, (t - 0.35) / 0.65)
		phase += TAU * freq / float(MIX_RATE)
		phase2 += TAU * (freq * 1.5) / float(MIX_RATE)
		var env := minf(t * 22.0, 1.0) * pow(1.0 - t, 1.4)
		var sample := (sin(phase) * 0.72 + sin(phase2) * 0.28) * amp * env
		data.encode_s16(i * 2, clampi(int(sample * 32767.0), -32768, 32767))
	return _wrap_wav(data)


func _make_gentle_splash(duration: float, amp: float) -> AudioStreamWAV:
	# Soft watery bubble bloop (friendly & kind, never a harsh buzzer)
	var count := int(MIX_RATE * duration)
	var data := PackedByteArray()
	data.resize(count * 2)
	var phase := 0.0
	for i in range(count):
		var t := float(i) / float(max(count - 1, 1))
		var freq := lerpf(480.0, 260.0, t) + sin(t * TAU * 4.5) * 42.0
		phase += TAU * freq / float(MIX_RATE)
		var env := minf(t * 16.0, 1.0) * pow(1.0 - t, 1.3)
		var sample := sin(phase) * amp * env
		data.encode_s16(i * 2, clampi(int(sample * 32767.0), -32768, 32767))
	return _wrap_wav(data)


func _make_sweep(f_start: float, f_end: float, duration: float, amp: float) -> AudioStreamWAV:
	var count := int(MIX_RATE * duration)
	var data := PackedByteArray()
	data.resize(count * 2)
	var phase := 0.0
	for i in range(count):
		var t := float(i) / float(max(count - 1, 1))
		var freq := lerpf(f_start, f_end, t)
		var env := sin(t * PI) * (1.0 - t * 0.35)
		phase += TAU * freq / float(MIX_RATE)
		var sample := sin(phase) * amp * env
		data.encode_s16(i * 2, clampi(int(sample * 32767.0), -32768, 32767))
	return _wrap_wav(data)


func _make_notes(freqs: Array, note_dur: float, amp: float) -> AudioStreamWAV:
	var note_samples := int(MIX_RATE * note_dur)
	var total := note_samples * freqs.size()
	var data := PackedByteArray()
	data.resize(total * 2)
	var idx := 0
	for freq_v in freqs:
		var freq := float(freq_v)
		for i in range(note_samples):
			var t := float(i) / float(max(note_samples - 1, 1))
			var env := minf(t * 14.0, 1.0) * pow(1.0 - t, 1.25)
			var angle := TAU * freq * float(i) / float(MIX_RATE)
			var sample := (sin(angle) * 0.78 + sin(angle * 2.0) * 0.22) * amp * env
			data.encode_s16(idx * 2, clampi(int(sample * 32767.0), -32768, 32767))
			idx += 1
	return _wrap_wav(data)


func _make_step(duration: float, amp: float) -> AudioStreamWAV:
	var count := int(MIX_RATE * duration)
	var data := PackedByteArray()
	data.resize(count * 2)
	var phase := 0.0
	for i in range(count):
		var t := float(i) / float(max(count - 1, 1))
		var freq := lerpf(155.0, 72.0, t)
		phase += TAU * freq / float(MIX_RATE)
		var env := pow(1.0 - t, 2.2)
		var sample := sin(phase) * amp * env
		data.encode_s16(i * 2, clampi(int(sample * 32767.0), -32768, 32767))
	return _wrap_wav(data)


func _wrap_wav(pcm: PackedByteArray) -> AudioStreamWAV:
	var wav := AudioStreamWAV.new()
	wav.format = AudioStreamWAV.FORMAT_16_BITS
	wav.mix_rate = MIX_RATE
	wav.stereo = false
	wav.data = pcm
	return wav
