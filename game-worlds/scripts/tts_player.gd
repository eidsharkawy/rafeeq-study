extends Node
class_name TtsPlayer

## Arabic spoken instructions via the server Phonon TTS (game pattern from
## the web app: GET /api/tts?text=…&accent=ar-EG, Phonon-only Arabic — never
## a browser/robot voice). On Web the request goes through an <audio>
## element on the same origin so the student session cookie is sent; on
## native builds the MP3 is downloaded with HTTPRequest (same session
## cookie jar pattern as ApiClient) and played as AudioStreamMP3.
## Text is capped at the route's 260-char limit. Mute is honoured.

const MAX_TEXT := 260

var muted: bool = false

var _player: AudioStreamPlayer
var _http: HTTPRequest
var _native_cookies: String = ""
var _speak_seq: int = 0


func _ready() -> void:
	_player = AudioStreamPlayer.new()
	_player.bus = &"Master"
	add_child(_player)
	if OS.has_feature("web"):
		JavaScriptBridge.eval("""
		(function() {
			if (window.__rafiqWorldsAudio) return;
			window.__rafiqWorldsAudio = new Audio();
			window.__rafiqWorldsAudio.preload = 'auto';
			window.__rafiqWorldsSpeak = function(url) {
				try {
					window.__rafiqWorldsAudio.pause();
					window.__rafiqWorldsAudio.src = url;
					window.__rafiqWorldsAudio.play();
				} catch (e) {}
			};
			window.__rafiqWorldsStop = function() {
				try { window.__rafiqWorldsAudio.pause(); } catch (e) {}
			};
		})();
		""", true)


func set_muted(value: bool) -> void:
	muted = value
	if muted:
		stop()


func stop() -> void:
	_speak_seq += 1
	if _player.playing:
		_player.stop()
	if OS.has_feature("web"):
		JavaScriptBridge.eval("if (window.__rafiqWorldsStop) window.__rafiqWorldsStop();", true)


func speak(text: String) -> void:
	if muted:
		return
	var clean := text.replace("\n", " ").strip_edges()
	if clean == "":
		return
	if clean.length() > MAX_TEXT:
		clean = clean.substr(0, MAX_TEXT)
	_speak_seq += 1
	var seq := _speak_seq
	var path := "/api/tts?text=" + clean.uri_encode() + "&accent=ar-EG"
	if OS.has_feature("web"):
		var js := "if (window.__rafiqWorldsSpeak) window.__rafiqWorldsSpeak(%s);" % JSON.stringify(path)
		JavaScriptBridge.eval(js, true)
		return
	_speak_native(ApiClient.REMOTE_BASE_URL + path, seq)


func _speak_native(url: String, seq: int) -> void:
	if _http and is_instance_valid(_http):
		_http.queue_free()
	_http = HTTPRequest.new()
	add_child(_http)
	var headers := PackedStringArray(["Accept: audio/mpeg"])
	if _native_cookies != "":
		headers.append("Cookie: " + _native_cookies)
	var http := _http
	http.request_completed.connect(func(_result: int, code: int, resp_headers: PackedStringArray, body: PackedByteArray) -> void:
		for h in resp_headers:
			if h.to_lower().begins_with("set-cookie:"):
				var part := h.substr(11).strip_edges().split(";")[0]
				if part != "":
					_native_cookies = part if _native_cookies == "" else (_native_cookies + "; " + part)
		http.queue_free()
		if seq != _speak_seq or muted or code != 200 or body.is_empty():
			return
		var stream := AudioStreamMP3.new()
		stream.data = body
		_player.stream = stream
		_player.play()
	)
	if http.request(url, headers, HTTPClient.METHOD_GET) != OK:
		http.queue_free()
