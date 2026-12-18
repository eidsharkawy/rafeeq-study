extends Node
class_name ApiClient

## Rafiq 3D API bridge.
## - On Web: uses JavaScriptBridge fetch(..., { credentials: "include" }) so the
##   existing student session cookie is sent automatically (relative same-origin URLs).
## - Off Web: uses HTTPRequest against https://study.claimer.cc.
## - Demo mode (?demo=1 on Web or --demo CLI arg): serves local demo questions
##   explicitly labelled "سؤال تجريبي" and NEVER claims XP.

const REMOTE_BASE_URL := "https://study.claimer.cc"

var demo_mode: bool = false

var _req_counter: int = 0
var _web_pending: Dictionary = {} # req_id -> { callback: Callable, elapsed: float }
var _native_cookies: String = ""
var _demo_index: Dictionary = { "demo-sci": 0, "demo-math": 0 }

const DEMO_SUBJECTS := [
	{ "id": "demo-sci", "name": "العلوم", "color": "#0F766E", "icon": "flask", "subjectType": "science", "gradeLevel": "" },
	{ "id": "demo-math", "name": "الرياضيات", "color": "#2563EB", "icon": "calculator", "subjectType": "math", "gradeLevel": "" },
]

const DEMO_QUESTIONS := {
	"demo-sci": [
		{
			"questionId": "demo-sci-1",
			"prompt": "ما الغاز الذي تتنفسه النباتات أثناء عملية البناء الضوئي؟",
			"options": ["ثاني أكسيد الكربون", "النيتروجين", "الهيليوم", "الأرجون"],
			"correct": "ثاني أكسيد الكربون",
			"explanation": "تستخدم النباتات ثاني أكسيد الكربون والماء وضوء الشمس لصنع غذائها وإطلاق الأكسجين.",
		},
		{
			"questionId": "demo-sci-2",
			"prompt": "أي كوكب يُعرف بالكوكب الأحمر في مجموعتنا الشمسية؟",
			"options": ["المريخ", "المشتري", "الزهرة", "عطارد"],
			"correct": "المريخ",
			"explanation": "يظهر المريخ باللون الأحمر بسبب وجود أكسيد الحديد (الصدأ) على سطحه.",
		},
	],
	"demo-math": [
		{
			"questionId": "demo-math-1",
			"prompt": "ما ناتج ضرب ٧ × ٨؟",
			"options": ["٥٦", "٥٤", "٤٨", "٦٤"],
			"correct": "٥٦",
			"explanation": "٧ × ٨ يساوي ٥٦، ويمكن حسابها بجمع ٧ ثماني مرات.",
		},
		{
			"questionId": "demo-math-2",
			"prompt": "كم عدد أضلاع الشكل السداسي المنتظم؟",
			"options": ["٦ أضلاع", "٥ أضلاع", "٧ أضلاع", "٨ أضلاع"],
			"correct": "٦ أضلاع",
			"explanation": "الشكل السداسي له ٦ أضلاع و٦ زوايا متساوية في الشكل المنتظم.",
		},
	],
}



## Demo family (phase 2): labelled demo siblings so the courtyard shows the
## real-student system without any real child data. Never saved anywhere.
const DEMO_FAMILY := {
	"player": {
		"name": "طالب تجريبي", "gender": "boy", "ageBand": "medium", "level": 3,
		"appearance": { "skinTone": "light", "hairStyle": "short", "hairColor": "black", "eyes": "brown", "glasses": "none", "outfit": "teal" },
		"isPlayer": true,
	},
	"siblings": [
		{
			"name": "نورة", "gender": "girl", "ageBand": "medium", "level": 5,
			"appearance": { "skinTone": "medium", "hairStyle": "long", "hairColor": "brown", "eyes": "brown", "glasses": "round", "outfit": "pink" },
			"isPlayer": false,
		},
		{
			"name": "يوسف", "gender": "boy", "ageBand": "medium", "level": 4,
			"appearance": { "skinTone": "tan", "hairStyle": "spiky", "hairColor": "black", "eyes": "black", "glasses": "none", "outfit": "blue" },
			"isPlayer": false,
		},
		{
			"name": "مصعب", "gender": "boy", "ageBand": "small", "level": 2,
			"appearance": { "skinTone": "light", "hairStyle": "curly", "hairColor": "brown", "eyes": "hazel", "glasses": "none", "outfit": "yellow" },
			"isPlayer": false,
		},
	],
}

func _ready() -> void:
	demo_mode = _detect_demo_mode()
	if OS.has_feature("web"):
		_init_web_bridge()


func _detect_demo_mode() -> bool:
	if OS.has_feature("web"):
		var search := str(JavaScriptBridge.eval("window.location.search || ''", true))
		if search.find("demo=1") != -1 or search.find("demo=true") != -1:
			return true
	for arg in OS.get_cmdline_args():
		if arg == "--demo" or arg == "demo=1":
			return true
	for arg in OS.get_cmdline_user_args():
		if arg == "--demo" or arg == "demo=1":
			return true
	return false


func _base_url() -> String:
	return "" if OS.has_feature("web") else REMOTE_BASE_URL


func _init_web_bridge() -> void:
	var js := """
	(function() {
		if (window.__rafiqBridgeReady) return;
		window.__rafiqBridgeReady = true;
		window.__rafiqHttpResults = {};
		window.__rafiqFetch = function(id, url, method, bodyStr) {
			var opts = {
				method: method,
				credentials: 'include',
				headers: {}
			};
			if (bodyStr && bodyStr.length > 0) {
				opts.headers['Content-Type'] = 'application/json';
				opts.body = bodyStr;
			}
			fetch(url, opts).then(function(res) {
				return res.text().then(function(txt) {
					window.__rafiqHttpResults[id] = JSON.stringify({
						done: true,
						status: res.status,
						body: txt
					});
				});
			}).catch(function(err) {
				window.__rafiqHttpResults[id] = JSON.stringify({
					done: true,
					status: 0,
					body: '',
					error: String(err || 'network_error')
				});
			});
		};
		window.__rafiqTakeResult = function(id) {
			if (!window.__rafiqHttpResults || !(id in window.__rafiqHttpResults)) return '';
			var val = window.__rafiqHttpResults[id];
			delete window.__rafiqHttpResults[id];
			return val;
		};
	})();
	"""
	JavaScriptBridge.eval(js, true)


func _process(delta: float) -> void:
	if _web_pending.is_empty() or not OS.has_feature("web"):
		return
	var done_ids: Array = []
	for req_id in _web_pending.keys():
		var entry: Dictionary = _web_pending[req_id]
		entry["elapsed"] = float(entry["elapsed"]) + delta
		var raw := str(JavaScriptBridge.eval("window.__rafiqTakeResult('%s')" % req_id, true))
		if raw != "":
			done_ids.append({ "id": req_id, "raw": raw })
		elif float(entry["elapsed"]) > 15.0:
			done_ids.append({ "id": req_id, "raw": '{"done":true,"status":0,"body":"","error":"timeout"}' })
	for item in done_ids:
		var rid: String = item["id"]
		var cb: Callable = _web_pending[rid]["callback"]
		_web_pending.erase(rid)
		var parsed: Variant = JSON.parse_string(item["raw"])
		if typeof(parsed) == TYPE_DICTIONARY:
			var status := int(parsed.get("status", 0))
			var body_str := str(parsed.get("body", ""))
			var body_json: Variant = JSON.parse_string(body_str) if body_str != "" else {}
			if typeof(body_json) != TYPE_DICTIONARY:
				body_json = {}
			cb.call(status, body_json)
		else:
			cb.call(0, { "error": "تعذّر الاتصال بالخادم" })


func _request(method: String, path: String, payload: Dictionary, callback: Callable) -> void:
	var url := _base_url() + path
	var body_str := JSON.stringify(payload) if not payload.is_empty() else ""

	if OS.has_feature("web"):
		_req_counter += 1
		var req_id := "r%d" % _req_counter
		_web_pending[req_id] = { "callback": callback, "elapsed": 0.0 }
		var js_call := "window.__rafiqFetch(%s, %s, %s, %s);" % [
			JSON.stringify(req_id),
			JSON.stringify(url),
			JSON.stringify(method),
			JSON.stringify(body_str),
		]
		JavaScriptBridge.eval(js_call, true)
		return

	var http := HTTPRequest.new()
	add_child(http)
	var headers := PackedStringArray(["Accept: application/json"])
	if body_str != "":
		headers.append("Content-Type: application/json")
	if _native_cookies != "":
		headers.append("Cookie: " + _native_cookies)

	http.request_completed.connect(func(_result: int, response_code: int, resp_headers: PackedStringArray, body: PackedByteArray) -> void:
		for h in resp_headers:
			if h.to_lower().begins_with("set-cookie:"):
				var cookie_part := h.substr(11).strip_edges().split(";")[0]
				if cookie_part != "":
					_native_cookies = cookie_part if _native_cookies == "" else (_native_cookies + "; " + cookie_part)
		var text := body.get_string_from_utf8()
		var parsed: Variant = JSON.parse_string(text) if text != "" else {}
		if typeof(parsed) != TYPE_DICTIONARY:
			parsed = {}
		http.queue_free()
		callback.call(response_code, parsed)
	)

	var http_method := HTTPClient.METHOD_GET
	if method == "POST":
		http_method = HTTPClient.METHOD_POST
	elif method == "PATCH":
		http_method = HTTPClient.METHOD_PATCH
	var err := http.request(url, headers, http_method, body_str)
	if err != OK:
		http.queue_free()
		callback.call(0, { "error": "تعذّر بدء الاتصال بالخادم" })


func fetch_session(callback: Callable) -> void:
	if demo_mode:
		call_deferred("_emit_demo_session", callback)
		return
	_request("GET", "/api/game3d/session", {}, callback)


func _emit_demo_session(callback: Callable) -> void:
	callback.call(200, {
		"student": { "name": "طالب تجريبي" },
		"family": DEMO_FAMILY.duplicate(true),
		"xpTotal": 0,
		"xpToday": 0,
		"subjects": DEMO_SUBJECTS.duplicate(true),
		"demo": true,
	})


func login_student(username: String, password: String, callback: Callable) -> void:
	_request("POST", "/api/auth/student", {
		"username": username,
		"password": password,
	}, callback)


func fetch_question(folder_id: String, callback: Callable) -> void:
	if demo_mode:
		call_deferred("_emit_demo_question", folder_id, callback)
		return
	var path := "/api/game3d/question"
	if folder_id != "":
		path += "?folderId=" + folder_id.uri_encode()
	_request("GET", path, {}, callback)


func _demo_subject_name(folder_id: String) -> String:
	for s in DEMO_SUBJECTS:
		if str(s.get("id", "")) == folder_id:
			return str(s.get("name", ""))
	return ""


func _emit_demo_question(folder_id: String, callback: Callable) -> void:
	var key := folder_id.strip_edges()
	if key == "" or not DEMO_QUESTIONS.has(key):
		callback.call(404, { "error": "لا توجد أسئلة متاحة في هذه المادة بعد", "demo": true })
		return
	var list: Array = DEMO_QUESTIONS[key]
	if list.is_empty():
		callback.call(404, { "error": "لا توجد أسئلة متاحة في هذه المادة بعد", "demo": true })
		return
	var idx := int(_demo_index.get(key, 0)) % list.size()
	_demo_index[key] = idx + 1
	var q: Dictionary = list[idx]
	var subj_name := _demo_subject_name(key)
	callback.call(200, {
		"question": {
			"questionId": q["questionId"],
			"prompt": q["prompt"],
			"options": q["options"].duplicate(),
		},
		"subject": { "id": key, "name": subj_name },
		"demo": true,
	})


func submit_answer(question_id: String, choice: String, callback: Callable) -> void:
	if demo_mode:
		call_deferred("_emit_demo_answer", question_id, choice, callback)
		return
	_request("POST", "/api/game3d/answer", {
		"questionId": question_id,
		"choice": choice,
	}, callback)


func _emit_demo_answer(question_id: String, choice: String, callback: Callable) -> void:
	var found: Dictionary = {}
	for key in DEMO_QUESTIONS.keys():
		for item in DEMO_QUESTIONS[key]:
			if item["questionId"] == question_id:
				found = item
				break
	if found.is_empty():
		callback.call(404, { "error": "السؤال التجريبي غير موجود" })
		return
	var correct := choice.strip_edges() == str(found["correct"]).strip_edges()
	# Demo mode NEVER claims or awards XP.
	callback.call(200, {
		"correct": correct,
		"correctAnswer": found["correct"],
		"explanation": found["explanation"],
		"xpEarned": 0,
		"xpTotal": 0,
		"xpToday": 0,
		"demo": true,
	})


## --- Golden slice («الشريحة الذهبية») ---
## Mission + trees come from the server; grading/points/XP are server-only.
## Demo mode serves one labelled demo mission and never claims XP or a
## persistent tree.

func fetch_golden(callback: Callable) -> void:
	if demo_mode:
		call_deferred("_emit_demo_golden", callback)
		return
	_request("GET", "/api/game3d/golden", {}, callback)


func _emit_demo_golden(callback: Callable) -> void:
	callback.call(200, {
		"student": { "name": "طالب تجريبي" },
		"family": DEMO_FAMILY.duplicate(true),
		"xpTotal": 0,
		"xpToday": 0,
		"subjects": DEMO_SUBJECTS.duplicate(true),
		"trees": [],
		"mission": {
			"question": {
				"questionId": "demo-golden-1",
				"prompt": "سؤال تجريبي: ما الغاز الذي تتنفسه النباتات أثناء عملية البناء الضوئي؟",
				"options": ["النيتروجين", "ثاني أكسيد الكربون", "الهيليوم", "الأرجون"],
			},
			"subjectName": "العلوم",
			"pendingPoints": 0,
		},
		"demo": true,
	})


func submit_golden_answer(question_id: String, choice: String, callback: Callable) -> void:
	if demo_mode:
		call_deferred("_emit_demo_golden_answer", question_id, choice, callback)
		return
	_request("POST", "/api/game3d/golden/answer", {
		"questionId": question_id,
		"choice": choice,
	}, callback)


func _emit_demo_golden_answer(_question_id: String, choice: String, callback: Callable) -> void:
	var correct := choice.strip_edges() == "ثاني أكسيد الكربون"
	# Demo mode NEVER claims XP, recovered points, or persistent trees.
	callback.call(200, {
		"correct": correct,
		"correctAnswer": "ثاني أكسيد الكربون",
		"explanation": "تستخدم النباتات ثاني أكسيد الكربون والماء وضوء الشمس لصنع غذائها.",
		"xpEarned": 0,
		"xpTotal": 0,
		"xpToday": 0,
		"recoveredPoints": 0,
		"pendingPoints": 0,
		"tree": null,
		"treeCreated": false,
		"trees": [],
		"nextMission": null,
		"demo": true,
	})


## --- Character editor (phase 3) ---
## Saves the player's own appearance (catalog ids only) to their profile;
## the server validates ids and only ever edits the session student.
## Demo mode applies locally and never claims a saved profile.

func save_appearance(appearance: Dictionary, callback: Callable) -> void:
	if demo_mode:
		callback.call(200, { "ok": true, "demo": true, "appearance": appearance.duplicate(true) })
		return
	_request("PATCH", "/api/children/me", { "appearance": appearance }, callback)
