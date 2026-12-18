extends ApiClient
class_name WorldsApi

## «مختبر حي» — game-worlds (science world) API client.
## Same Web fetch bridge + session cookie + demo mode as ApiClient
## (scripts/api_client.gd); only the game-worlds routes live here.
##
## Server contract (src/lib/game-worlds.ts — grading/stars/XP are
## server-only; public payloads NEVER carry the correct answer):
##
## GET  /api/game-worlds/science ->
##   { worldId, student:{name}, family:{player, siblings}|null,
##     scienceSubjects:[{id,name,color,icon,subjectType,gradeLevel}],
##     stations:[{id,kind,title,instruction,
##                status:"available"|"completed"|"locked",
##                attempts,stars,completedAt,
##                question:{questionId,prompt,options}|null}],
##     caveMission:{question:{questionId,prompt,options},
##                  subjectName,pendingPoints}|null,
##     progress:{stations:[{stationId,attempts,stars,completedAt}],
##               completedCount,totalStars},
##     pets:[{questionId,tamedAt}], xpTotal, xpToday }
##
## POST /api/game-worlds/answer {stationId, questionId, choice} ->
##   { correct, correctAnswer, explanation, xpEarned, xpTotal, xpToday,
##     stars, attempts, progress, completedCount, totalStations }
##
## POST /api/game-worlds/cave-answer {questionId, choice} ->
##   { correct, correctAnswer, explanation, xpEarned, xpTotal, xpToday,
##     recoveredPoints, pendingPoints, petTamed,
##     pet:{questionId,tamedAt}|null, pets:[...],
##     nextCaveMission:{question,subjectName,pendingPoints}|null }
##
## Demo mode (?demo=1 / --demo): local science demo data, clearly labelled
## («تجريبي») in every payload, and NEVER claims XP, stars or pets as real:
## xpEarned is always 0 and every payload carries demo=true.

const DEMO_STATIONS: Array = [
	{
		"id": "heat", "kind": "heat",
		"title": "محطة الحرارة والجسيمات",
		"instruction": "سخّن المادة ببطء وراقب مقياس الحرارة وحركة الجسيمات: كلما ارتفعت الحرارة ازدادت سرعة الجسيمات وتباعدت. جرّب بنفسك ثم أجب عن سؤال التجربة.",
		"question": {
			"questionId": "demo-world-heat-1",
			"prompt": "سؤال تجريبي: ماذا يحدث لجسيمات المادة عندما ترتفع درجة حرارتها؟",
			"options": ["تتحرك أسرع وتتباعد", "تتوقف عن الحركة", "تتحرك أبطأ وتتقارب", "تختفي تمامًا"],
		},
		"correct": "تتحرك أسرع وتتباعد",
		"explanation": "عندما ترتفع الحرارة تكتسب الجسيمات طاقة أكبر، فتتحرك بسرعة أعلى وتتباعد عن بعضها.",
	},
	{
		"id": "states", "kind": "states",
		"title": "محطة حالات المادة",
		"instruction": "بدّل بين التسخين والتبريد ولاحظ كيف تتحول المادة بين الصلبة والسائلة والغازية، وكيف يتغير ترتيب الجسيمات في كل حالة. جرّب بنفسك ثم أجب عن سؤال التجربة.",
		"question": {
			"questionId": "demo-world-states-1",
			"prompt": "سؤال تجريبي: عندما نبرّد بخار الماء، إلى ماذا يتحول؟",
			"options": ["إلى ماء سائل (تكاثف)", "إلى ثلج مباشرة دائمًا", "إلى نار", "لا يحدث له شيء"],
		},
		"correct": "إلى ماء سائل (تكاثف)",
		"explanation": "تبريد البخار يفقده الطاقة فتتقارب جسيماته ويتكاثف إلى ماء سائل.",
	},
	{
		"id": "energy", "kind": "energy",
		"title": "محطة الطاقة الداخلية",
		"instruction": "زوّد المادة بالطاقة أو اسحبها منها وراقب طاقتها الداخلية وحركتها: الطاقة المكتسبة ترفع حركة الجسيمات، وفقدانها يهدّئها. جرّب بنفسك ثم أجب عن سؤال التجربة.",
		"question": {
			"questionId": "demo-world-energy-1",
			"prompt": "سؤال تجريبي: عند خلط كوب ماء ساخن (٨٠°) مع كوب ماء بارد (٢٠°) متساويين، تستقر درجة حرارة الخليط عند…",
			"options": ["قيمة بينهما قريبة من ٥٠°", "٨٠° كما هي", "٢٠° كما هي", "١٠٠°"],
		},
		"correct": "قيمة بينهما قريبة من ٥٠°",
		"explanation": "تنتقل الحرارة من الساخن إلى البارد حتى تتساوى الدرجة، فتستقر عند قيمة بين الدرجتين.",
	},
]

const DEMO_CAVE_QUESTION := {
	"questionId": "demo-world-cave-1",
	"prompt": "سؤال كهف تجريبي: ما وحدة قياس درجة الحرارة؟",
	"options": ["الدرجة السيليزية", "المتر", "الكيلوجرام", "اللتر"],
	"correct": "الدرجة السيليزية",
	"explanation": "نقيس درجة الحرارة بالدرجة السيليزية (°م) باستخدام الترمومتر.",
}

var _demo_completed: Dictionary = {} # stationId -> stars
var _demo_attempts: Dictionary = {} # stationId -> wrong attempts
var _demo_pet_tamed: bool = false


func fetch_science(callback: Callable) -> void:
	if demo_mode:
		call_deferred("_emit_demo_science", callback)
		return
	_request("GET", "/api/game-worlds/science", {}, callback)


func submit_station_answer(station_id: String, question_id: String, choice: String, callback: Callable) -> void:
	if demo_mode:
		call_deferred("_emit_demo_station_answer", station_id, question_id, choice, callback)
		return
	_request("POST", "/api/game-worlds/answer", {
		"stationId": station_id,
		"questionId": question_id,
		"choice": choice,
	}, callback)


func submit_cave_answer(question_id: String, choice: String, callback: Callable) -> void:
	if demo_mode:
		call_deferred("_emit_demo_cave_answer", question_id, choice, callback)
		return
	_request("POST", "/api/game-worlds/cave-answer", {
		"questionId": question_id,
		"choice": choice,
	}, callback)


# ---------------------------------------------------------------- demo data

func _demo_progress() -> Dictionary:
	var stations: Array = []
	var total_stars := 0
	var completed := 0
	for def in DEMO_STATIONS:
		var sid := str(def["id"])
		var stars := int(_demo_completed.get(sid, 0))
		if stars > 0:
			completed += 1
			total_stars += stars
		stations.append({
			"stationId": sid,
			"attempts": int(_demo_attempts.get(sid, 0)),
			"stars": stars,
			"completedAt": "demo" if stars > 0 else null,
		})
	return { "stations": stations, "completedCount": completed, "totalStars": total_stars }


func _emit_demo_science(callback: Callable) -> void:
	var stations: Array = []
	for def in DEMO_STATIONS:
		var sid := str(def["id"])
		var stars := int(_demo_completed.get(sid, 0))
		stations.append({
			"id": sid,
			"kind": str(def["kind"]),
			"title": str(def["title"]),
			"instruction": str(def["instruction"]),
			"status": "completed" if stars > 0 else "available",
			"attempts": int(_demo_attempts.get(sid, 0)),
			"stars": stars,
			"completedAt": "demo" if stars > 0 else null,
			"question": (def["question"] as Dictionary).duplicate(true),
		})
	var cave: Variant = null
	if not _demo_pet_tamed:
		cave = {
			"question": {
				"questionId": DEMO_CAVE_QUESTION["questionId"],
				"prompt": DEMO_CAVE_QUESTION["prompt"],
				"options": (DEMO_CAVE_QUESTION["options"] as Array).duplicate(),
			},
			"subjectName": "العلوم",
			"pendingPoints": 0,
		}
	callback.call(200, {
		"worldId": "science-lab",
		"student": { "name": "طالب تجريبي" },
		"family": DEMO_FAMILY.duplicate(true),
		"scienceSubjects": DEMO_SUBJECTS.duplicate(true),
		"stations": stations,
		"caveMission": cave,
		"progress": _demo_progress(),
		"pets": [{ "questionId": DEMO_CAVE_QUESTION["questionId"], "tamedAt": "demo" }] if _demo_pet_tamed else [],
		"xpTotal": 0,
		"xpToday": 0,
		"demo": true,
	})


func _demo_station_def(station_id: String) -> Dictionary:
	for def in DEMO_STATIONS:
		if str(def["id"]) == station_id:
			return def
	return {}


func _emit_demo_station_answer(station_id: String, question_id: String, choice: String, callback: Callable) -> void:
	var def := _demo_station_def(station_id)
	if def.is_empty() or str((def.get("question", {}) as Dictionary).get("questionId", "")) != question_id:
		callback.call(404, { "error": "السؤال التجريبي غير موجود", "demo": true })
		return
	var correct := choice.strip_edges() == str(def["correct"]).strip_edges()
	var attempts := int(_demo_attempts.get(station_id, 0))
	var stars := int(_demo_completed.get(station_id, 0))
	if not correct:
		attempts += 1
		_demo_attempts[station_id] = attempts
	elif stars == 0:
		stars = maxi(1, 3 - mini(attempts, 2))
		_demo_completed[station_id] = stars
	var progress := _demo_progress()
	# Demo mode NEVER awards XP.
	callback.call(200, {
		"correct": correct,
		"correctAnswer": def["correct"],
		"explanation": def["explanation"],
		"xpEarned": 0,
		"xpTotal": 0,
		"xpToday": 0,
		"stars": stars,
		"attempts": attempts,
		"progress": progress,
		"completedCount": int(progress["completedCount"]),
		"totalStations": DEMO_STATIONS.size(),
		"demo": true,
	})


func _emit_demo_cave_answer(question_id: String, choice: String, callback: Callable) -> void:
	if question_id != str(DEMO_CAVE_QUESTION["questionId"]):
		callback.call(404, { "error": "سؤال الكهف التجريبي غير موجود", "demo": true })
		return
	var correct := choice.strip_edges() == str(DEMO_CAVE_QUESTION["correct"]).strip_edges()
	var pet: Variant = null
	if correct and not _demo_pet_tamed:
		_demo_pet_tamed = true
		pet = { "questionId": question_id, "tamedAt": "demo" }
	# Demo mode NEVER awards XP or recovered points.
	callback.call(200, {
		"correct": correct,
		"correctAnswer": DEMO_CAVE_QUESTION["correct"],
		"explanation": DEMO_CAVE_QUESTION["explanation"],
		"xpEarned": 0,
		"xpTotal": 0,
		"xpToday": 0,
		"recoveredPoints": 0,
		"pendingPoints": 0,
		"petTamed": correct and pet != null,
		"pet": pet,
		"pets": [pet] if pet != null else [],
		"nextCaveMission": null,
		"demo": true,
	})
