extends RefCounted
class_name CharacterBuilder

## Shared procedural student character (phases 2+3): builds the same body
## for the player and for sibling NPCs from the appearance catalog —
## skin, hair style/color, eye color, glasses, outfit, boy/girl silhouette.
## Zero assets; returns the limb pivots callers animate.


static func mat(color: Color, rough: float, rim_strength: float = 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = rough
	if rim_strength > 0.0:
		m.rim_enabled = true
		m.rim = rim_strength
		m.rim_tint = 0.45
	return m


static func sphere(parent: Node3D, r: float, material: Material, pos: Vector3, scl: Vector3 = Vector3.ONE) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var s := SphereMesh.new()
	s.radius = r
	s.height = r * 2.0
	s.radial_segments = 16
	s.rings = 10
	mi.mesh = s
	mi.material_override = material
	mi.position = pos
	mi.scale = scl
	parent.add_child(mi)
	return mi


static func capsule(parent: Node3D, r: float, h: float, material: Material, pos: Vector3) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var c := CapsuleMesh.new()
	c.radius = r
	c.height = h
	c.radial_segments = 12
	c.rings = 6
	mi.mesh = c
	mi.material_override = material
	mi.position = pos
	parent.add_child(mi)
	return mi


static func box(parent: Node3D, size: Vector3, material: Material, pos: Vector3, rot_deg: Vector3 = Vector3.ZERO) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var b := BoxMesh.new()
	b.size = size
	mi.mesh = b
	mi.material_override = material
	mi.position = pos
	mi.rotation_degrees = rot_deg
	parent.add_child(mi)
	return mi


static func cone(parent: Node3D, top_r: float, bottom_r: float, h: float, material: Material, pos: Vector3) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var c := CylinderMesh.new()
	c.top_radius = top_r
	c.bottom_radius = bottom_r
	c.height = h
	c.radial_segments = 18
	mi.mesh = c
	mi.material_override = material
	mi.position = pos
	parent.add_child(mi)
	return mi


## Build into `pivot` (feet at y=0). Returns limb pivots + backpack.
static func build(pivot: Node3D, gender: String, appearance: Dictionary) -> Dictionary:
	var a := AppearanceCatalog.resolve(appearance, gender)
	var girl := gender == "girl"
	var skin := mat(AppearanceCatalog.option_color("skinTone", str(a["skinTone"])), 0.56, 0.22)
	var hair_m := mat(AppearanceCatalog.option_color("hairColor", str(a["hairColor"])), 0.52, 0.34)
	var eye_m := mat(AppearanceCatalog.option_color("eyes", str(a["eyes"])), 0.15)
	var outfit_c := AppearanceCatalog.option_color("outfit", str(a["outfit"]))
	var outfit2_c := AppearanceCatalog.option_color("outfit", str(a["outfit"]), true)
	var top := mat(outfit_c, 0.48, 0.36)
	var bottom := mat(outfit2_c, 0.62, 0.24)
	var collar := mat(Color(0.98, 0.98, 0.95), 0.55, 0.20)
	var shoe := mat(outfit_c.lightened(0.12), 0.40, 0.28)
	var sole := mat(Color(0.97, 0.97, 0.96), 0.58, 0.15)
	var white := mat(Color.WHITE, 0.20)
	var cheek := mat(Color(0.96, 0.60, 0.56), 0.65)

	# Legs (girl: leggings in outfit-trim color under the dress)
	var left_leg := Node3D.new()
	left_leg.position = Vector3(-0.115, 0.64, 0.0)
	pivot.add_child(left_leg)
	_build_leg(left_leg, bottom if girl else bottom, skin if not girl else bottom, shoe, sole, girl)
	var right_leg := Node3D.new()
	right_leg.position = Vector3(0.115, 0.64, 0.0)
	pivot.add_child(right_leg)
	_build_leg(right_leg, bottom, skin if not girl else bottom, shoe, sole, girl)

	# Torso: polo for boys, dress (top + flared skirt) for girls
	var torso := capsule(pivot, 0.205, 0.50, top, Vector3(0.0, 0.87, 0.0))
	torso.scale = Vector3(1.0, 1.0, 0.92)
	if girl:
		cone(pivot, 0.19, 0.34, 0.34, top, Vector3(0.0, 0.66, 0.0))
		box(pivot, Vector3(0.30, 0.05, 0.30), bottom, Vector3(0.0, 0.82, 0.0))
	var collar_ring := sphere(pivot, 0.135, collar, Vector3(0.0, 1.11, 0.0), Vector3(1.15, 0.38, 1.1))
	collar_ring.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

	var left_arm := Node3D.new()
	left_arm.position = Vector3(-0.245, 1.04, 0.0)
	pivot.add_child(left_arm)
	_build_arm(left_arm, top, skin)
	var right_arm := Node3D.new()
	right_arm.position = Vector3(0.245, 1.04, 0.0)
	pivot.add_child(right_arm)
	_build_arm(right_arm, top, skin)

	# Backpack in outfit trim color
	var backpack := Node3D.new()
	backpack.position = Vector3(0.0, 0.89, -0.20)
	pivot.add_child(backpack)
	box(backpack, Vector3(0.29, 0.34, 0.14), mat(outfit2_c.lightened(0.15), 0.42, 0.34), Vector3.ZERO)
	box(backpack, Vector3(0.22, 0.15, 0.05), top, Vector3(0.0, -0.06, -0.08))

	# Head + face
	sphere(pivot, 0.215, skin, Vector3(0.0, 1.33, 0.0))
	for ex in [-0.074, 0.074]:
		sphere(pivot, 0.031, eye_m, Vector3(ex, 1.34, 0.192))
		sphere(pivot, 0.012, white, Vector3(ex + 0.010, 1.352, 0.218))
		var ch := sphere(pivot, 0.028, cheek, Vector3(ex * 1.48, 1.29, 0.185), Vector3(1.2, 0.7, 0.4))
		ch.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	box(pivot, Vector3(0.085, 0.022, 0.03), mat(Color(0.75, 0.32, 0.30), 0.5), Vector3(0.0, 1.265, 0.20))

	_build_hair(pivot, str(a["hairStyle"]), hair_m, girl, bottom)
	_build_glasses(pivot, str(a["glasses"]))

	return {
		"left_leg": left_leg, "right_leg": right_leg,
		"left_arm": left_arm, "right_arm": right_arm,
		"backpack": backpack, "appearance": a,
	}


static func _build_leg(parent: Node3D, upper_m: Material, lower_m: Material, shoe: Material, sole: Material, girl: bool) -> void:
	if girl:
		capsule(parent, 0.062, 0.52, lower_m, Vector3(0.0, -0.30, 0.0))
	else:
		capsule(parent, 0.078, 0.30, upper_m, Vector3(0.0, -0.14, 0.0))
		capsule(parent, 0.062, 0.34, lower_m, Vector3(0.0, -0.40, 0.0))
	box(parent, Vector3(0.14, 0.10, 0.24), shoe, Vector3(0.0, -0.57, 0.04))
	box(parent, Vector3(0.15, 0.032, 0.25), sole, Vector3(0.0, -0.625, 0.04))


static func _build_arm(parent: Node3D, sleeve: Material, skin: Material) -> void:
	sphere(parent, 0.074, sleeve, Vector3.ZERO)
	capsule(parent, 0.068, 0.22, sleeve, Vector3(0.0, -0.09, 0.0))
	capsule(parent, 0.054, 0.24, skin, Vector3(0.0, -0.26, 0.0))
	sphere(parent, 0.062, skin, Vector3(0.0, -0.39, 0.0))


static func _build_hair(pivot: Node3D, style: String, hair_m: Material, girl: bool, bow_m: Material) -> void:
	match style:
		"spiky":
			sphere(pivot, 0.218, hair_m, Vector3(0.0, 1.385, -0.025), Vector3(1.02, 0.82, 1.02))
			for i in range(5):
				var x := -0.12 + float(i) * 0.06
				var spike := cone(pivot, 0.0, 0.045, 0.16, hair_m, Vector3(x, 1.56, 0.0))
				spike.rotation_degrees.z = -x * 90.0
		"curly":
			for pos in [
				Vector3(-0.13, 1.44, 0.02), Vector3(-0.05, 1.52, 0.03),
				Vector3(0.05, 1.52, 0.03), Vector3(0.13, 1.44, 0.02),
				Vector3(0.0, 1.47, -0.08), Vector3(-0.16, 1.36, -0.04),
				Vector3(0.16, 1.36, -0.04),
			]:
				sphere(pivot, 0.085, hair_m, pos)
		"long":
			# Cap + back/side panels down to the shoulders
			sphere(pivot, 0.228, hair_m, Vector3(0.0, 1.375, -0.03), Vector3(1.04, 0.92, 1.05))
			capsule(pivot, 0.20, 0.62, hair_m, Vector3(0.0, 1.08, -0.13))
			capsule(pivot, 0.07, 0.44, hair_m, Vector3(-0.20, 1.12, 0.02))
			capsule(pivot, 0.07, 0.44, hair_m, Vector3(0.20, 1.12, 0.02))
		"ponytail":
			sphere(pivot, 0.224, hair_m, Vector3(0.0, 1.38, -0.025), Vector3(1.03, 0.88, 1.04))
			var tail := capsule(pivot, 0.075, 0.52, hair_m, Vector3(0.10, 1.22, -0.20))
			tail.rotation_degrees.x = 14.0
			sphere(pivot, 0.05, bow_m, Vector3(0.07, 1.47, -0.16))
		"bun":
			sphere(pivot, 0.224, hair_m, Vector3(0.0, 1.38, -0.025), Vector3(1.03, 0.88, 1.04))
			sphere(pivot, 0.10, hair_m, Vector3(0.0, 1.58, -0.05))
		_: # short
			sphere(pivot, 0.224, hair_m, Vector3(0.0, 1.375, -0.022), Vector3(1.03, 0.88, 1.04))
			sphere(pivot, 0.072, hair_m, Vector3(0.035, 1.555, 0.095), Vector3(1.3, 0.7, 1.0))
	if girl and style != "bun":
		# Small bow clip in outfit trim color
		sphere(pivot, 0.038, bow_m, Vector3(0.16, 1.48, 0.10), Vector3(1.3, 0.7, 0.7))
		sphere(pivot, 0.038, bow_m, Vector3(0.20, 1.44, 0.10), Vector3(1.3, 0.7, 0.7))


static func _build_glasses(pivot: Node3D, kind: String) -> void:
	if kind == "none" or kind == "":
		return
	if kind == "sunglasses":
		var dark := mat(Color(0.08, 0.08, 0.10), 0.25)
		box(pivot, Vector3(0.11, 0.085, 0.03), dark, Vector3(-0.078, 1.345, 0.20))
		box(pivot, Vector3(0.11, 0.085, 0.03), dark, Vector3(0.078, 1.345, 0.20))
		box(pivot, Vector3(0.05, 0.018, 0.02), dark, Vector3(0.0, 1.36, 0.205))
		return
	var frame := mat(Color.html("7A4FB5") if kind == "square" else Color.html("333A45"), 0.35)
	for gx in [-0.078, 0.078]:
		if kind == "square":
			# Hollow square frame from four thin bars so the eye stays visible
			box(pivot, Vector3(0.12, 0.018, 0.018), frame, Vector3(gx, 1.398, 0.20))
			box(pivot, Vector3(0.12, 0.018, 0.018), frame, Vector3(gx, 1.292, 0.20))
			box(pivot, Vector3(0.018, 0.11, 0.018), frame, Vector3(gx - 0.055, 1.345, 0.20))
			box(pivot, Vector3(0.018, 0.11, 0.018), frame, Vector3(gx + 0.055, 1.345, 0.20))
		else:
			var ring := MeshInstance3D.new()
			var torus := TorusMesh.new()
			torus.inner_radius = 0.042
			torus.outer_radius = 0.056
			ring.mesh = torus
			ring.material_override = frame
			ring.position = Vector3(gx, 1.345, 0.20)
			ring.rotation_degrees.x = 90.0
			pivot.add_child(ring)
	box(pivot, Vector3(0.045, 0.016, 0.016), frame, Vector3(0.0, 1.355, 0.205))
