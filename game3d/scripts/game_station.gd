extends Node3D
class_name GameStation

## Stylized low-poly playground game booth/kiosk in the Rafiq 3D Games Yard.
## Features a colored awning, counter, distinctive 3D shape icon, Arabic sign above,
## solid collision box, and glowing ground + floating near-marker when the student approaches.

var station_index: int = 0
var title_ar: String = ""
var href: String = ""
var desc_ar: String = ""
var booth_color: Color = Color(0.08, 0.48, 0.42)
var interact_radius: float = 3.8

var _icon_pivot: Node3D
var _marker_ring: MeshInstance3D
var _ring_mat: StandardMaterial3D
var _beacon_label: Label3D
var _time: float = 0.0
var _is_near: bool = false


func build(
	idx: int,
	title: String,
	route_href: String,
	description: String,
	color: Color,
	icon_type: String,
	bold_font: Font,
	shared_wood: Material,
	shared_cream: Material,
	shared_gold: Material,
	shared_dark: Material
) -> void:
	station_index = idx
	title_ar = title
	href = route_href
	desc_ar = description
	booth_color = color

	var primary_mat := _mat(color, 0.50)
	var light_mat := _mat(color.lightened(0.24), 0.52)

	# Raised booth deck / base
	var deck := _box(Vector3(3.10, 0.14, 1.95), shared_wood)
	deck.position = Vector3(0.0, 0.07, 0.0)
	deck.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(deck)

	# Front counter body (faces +Z local)
	var counter := _box(Vector3(2.84, 0.94, 1.48), primary_mat)
	counter.position = Vector3(0.0, 0.61, -0.05)
	add_child(counter)

	# Counter front cream panel & top ledge
	var front_panel := _box(Vector3(2.46, 0.64, 0.06), shared_cream)
	front_panel.position = Vector3(0.0, 0.56, 0.70)
	front_panel.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(front_panel)

	var ledge := _box(Vector3(2.98, 0.10, 1.66), shared_wood)
	ledge.position = Vector3(0.0, 1.11, 0.0)
	add_child(ledge)

	# Four corner awning pillars (instanced in a single MultiMesh draw call, shadow ON)
	var posts_mm := MultiMesh.new()
	posts_mm.transform_format = MultiMesh.TRANSFORM_3D
	var post_cyl := CylinderMesh.new()
	post_cyl.top_radius = 0.065
	post_cyl.bottom_radius = 0.065
	post_cyl.height = 2.55
	post_cyl.radial_segments = 12
	posts_mm.mesh = post_cyl
	posts_mm.instance_count = 4
	var pi := 0
	for px in [-1.32, 1.32]:
		for pz in [-0.70, 0.64]:
			posts_mm.set_instance_transform(pi, Transform3D(Basis.IDENTITY, Vector3(px, 1.40, pz)))
			pi += 1
	var posts_mmi := MultiMeshInstance3D.new()
	posts_mmi.multimesh = posts_mm
	posts_mmi.material_override = shared_wood
	add_child(posts_mmi)

	# Back display wall
	var back_wall := _box(Vector3(2.74, 1.56, 0.12), shared_cream)
	back_wall.position = Vector3(0.0, 1.90, -0.70)
	add_child(back_wall)

	# Striped sloped canopy / awning roof (single textured box instead of 5 meshes for low draw calls)
	var awning_pivot := Node3D.new()
	awning_pivot.position = Vector3(0.0, 2.74, 0.06)
	awning_pivot.rotation_degrees.x = 12.0
	add_child(awning_pivot)

	var awning_mat := StandardMaterial3D.new()
	awning_mat.albedo_texture = _make_awning_texture(color, Color(0.96, 0.93, 0.86))
	awning_mat.roughness = 0.56
	var canopy := _box(Vector3(3.12, 0.14, 2.02), awning_mat)
	awning_pivot.add_child(canopy)

	# Front valance trim
	var valance := _box(Vector3(3.14, 0.22, 0.08), shared_gold)
	valance.position = Vector3(0.0, -0.10, 0.99)
	valance.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	awning_pivot.add_child(valance)

	# Signboard above canopy with crisp Arabic game name
	var sign_border := _box(Vector3(3.16, 0.72, 0.08), shared_gold)
	sign_border.position = Vector3(0.0, 3.28, 0.42)
	sign_border.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(sign_border)

	var sign_bg := _box(Vector3(3.04, 0.62, 0.10), primary_mat)
	sign_bg.position = Vector3(0.0, 3.28, 0.44)
	add_child(sign_bg)

	var sign_lbl := Label3D.new()
	sign_lbl.text = title
	sign_lbl.font = bold_font
	sign_lbl.font_size = 44 if title.length() > 16 else 52
	sign_lbl.pixel_size = 0.0066
	sign_lbl.modulate = Color(1.0, 0.99, 0.95)
	sign_lbl.outline_size = 10
	sign_lbl.outline_modulate = Color(0.06, 0.12, 0.12, 0.94)
	sign_lbl.shaded = false
	sign_lbl.double_sided = false
	sign_lbl.text_direction = TextServer.DIRECTION_RTL
	sign_lbl.language = "ar"
	sign_lbl.position = Vector3(0.0, 3.28, 0.51)
	add_child(sign_lbl)

	# Distinctive procedural 3D icon sitting cleanly on the booth counter
	_icon_pivot = Node3D.new()
	_icon_pivot.position = Vector3(0.0, 1.62, 0.05)
	add_child(_icon_pivot)
	_build_icon(icon_type, primary_mat, light_mat, shared_gold, shared_cream, shared_dark)
	_disable_shadow_casting_recursive(_icon_pivot)

	# Ground glow pad in front of counter (+Z = 1.65)
	_ring_mat = StandardMaterial3D.new()
	_ring_mat.albedo_color = Color(color.r, color.g, color.b, 0.34)
	_ring_mat.emission_enabled = true
	_ring_mat.emission = color.lightened(0.2)
	_ring_mat.emission_energy_multiplier = 0.45
	_ring_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_ring_mat.roughness = 0.4

	_marker_ring = MeshInstance3D.new()
	var torus := TorusMesh.new()
	torus.inner_radius = 0.68
	torus.outer_radius = 0.88
	torus.rings = 20
	torus.ring_segments = 10
	_marker_ring.mesh = torus
	_marker_ring.material_override = _ring_mat
	_marker_ring.position = Vector3(0.0, 0.04, 1.55)
	_marker_ring.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_marker_ring)

	# Floating golden near-marker label ("العب!") that appears when student is nearby
	_beacon_label = Label3D.new()
	_beacon_label.text = "العب!"
	_beacon_label.font = bold_font
	_beacon_label.font_size = 54
	_beacon_label.pixel_size = 0.0062
	_beacon_label.modulate = Color(1.0, 0.86, 0.18)
	_beacon_label.outline_size = 14
	_beacon_label.outline_modulate = Color(0.14, 0.10, 0.02, 0.96)
	_beacon_label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	_beacon_label.shaded = false
	_beacon_label.position = Vector3(0.0, 4.02, 0.45)
	_beacon_label.visible = false
	add_child(_beacon_label)

	# Solid collider for booth footprint
	var sb := StaticBody3D.new()
	var cs := CollisionShape3D.new()
	var bs := BoxShape3D.new()
	bs.size = Vector3(3.12, 3.0, 1.96)
	cs.shape = bs
	cs.position = Vector3(0.0, 1.5, 0.0)
	sb.add_child(cs)
	add_child(sb)


func get_interaction_point() -> Vector3:
	return to_global(Vector3(0.0, 0.0, 1.55))


func update_station(player_pos: Vector3, delta: float) -> float:
	_time += delta
	var anchor := get_interaction_point()
	var dist := Vector2(anchor.x - player_pos.x, anchor.z - player_pos.z).length()
	_is_near = dist < interact_radius

	if _icon_pivot:
		_icon_pivot.rotation.y += delta * (1.8 if _is_near else 0.7)
		_icon_pivot.position.y = 1.62 + sin(_time * 2.6 + float(station_index)) * 0.06

	if _ring_mat and _marker_ring:
		if _is_near:
			var pulse := 0.96 + sin(_time * 6.0) * 0.10
			_marker_ring.scale = Vector3(pulse, 1.0, pulse)
			_ring_mat.albedo_color = Color(1.0, 0.82, 0.18, 0.78)
			_ring_mat.emission = Color(1.0, 0.78, 0.14)
			_ring_mat.emission_energy_multiplier = 1.35
		else:
			_marker_ring.scale = Vector3.ONE
			_ring_mat.albedo_color = Color(booth_color.r, booth_color.g, booth_color.b, 0.34)
			_ring_mat.emission = booth_color.lightened(0.2)
			_ring_mat.emission_energy_multiplier = 0.40

	if _beacon_label:
		_beacon_label.visible = _is_near
		if _is_near:
			_beacon_label.position.y = 4.02 + sin(_time * 4.5) * 0.10

	return dist


func _build_icon(
	icon_type: String,
	primary: Material,
	light: Material,
	gold: Material,
	cream: Material,
	dark: Material
) -> void:
	match icon_type:
		"balloon":
			var b := _sphere(0.28, primary)
			b.scale = Vector3(0.92, 1.15, 0.92)
			b.position = Vector3(0.0, 0.16, 0.0)
			_icon_pivot.add_child(b)
			var str_cyl := _cyl(0.02, 0.34, cream)
			str_cyl.position = Vector3(0.0, -0.24, 0.0)
			_icon_pivot.add_child(str_cyl)
		"cards":
			for ci in [-1, 0, 1]:
				var c := _box(Vector3(0.28, 0.38, 0.05), gold if ci == 0 else primary)
				c.position = Vector3(ci * 0.14, 0.0, ci * 0.06)
				c.rotation_degrees.z = -ci * 14.0
				_icon_pivot.add_child(c)
		"trophy":
			var cup := _cyl(0.22, 0.30, gold)
			cup.position = Vector3(0.0, 0.12, 0.0)
			_icon_pivot.add_child(cup)
			var stem := _cyl(0.06, 0.22, gold)
			stem.position = Vector3(0.0, -0.10, 0.0)
			_icon_pivot.add_child(stem)
			var base := _box(Vector3(0.32, 0.09, 0.32), dark)
			base.position = Vector3(0.0, -0.24, 0.0)
			_icon_pivot.add_child(base)
		"speaker":
			var box_s := _box(Vector3(0.26, 0.34, 0.24), primary)
			_icon_pivot.add_child(box_s)
			var cone := _cyl(0.14, 0.14, gold)
			cone.rotation_degrees.x = 90.0
			cone.position = Vector3(0.0, 0.0, 0.14)
			_icon_pivot.add_child(cone)
		"pairs":
			var left_b := _box(Vector3(0.24, 0.24, 0.24), primary)
			left_b.position = Vector3(-0.18, 0.0, 0.0)
			_icon_pivot.add_child(left_b)
			var right_b := _box(Vector3(0.24, 0.24, 0.24), gold)
			right_b.position = Vector3(0.18, 0.0, 0.0)
			_icon_pivot.add_child(right_b)
			var link := _box(Vector3(0.22, 0.07, 0.07), cream)
			_icon_pivot.add_child(link)
		"blocks":
			var offsets := [Vector3(-0.15, -0.12, 0.0), Vector3(0.15, -0.12, 0.0), Vector3(0.0, 0.14, 0.0)]
			for bi in range(3):
				var cube := _box(Vector3(0.22, 0.22, 0.22), gold if bi == 2 else (primary if bi == 0 else light))
				cube.position = offsets[bi]
				_icon_pivot.add_child(cube)
		"timer":
			var disc := _cyl(0.28, 0.09, cream)
			disc.rotation_degrees.x = 90.0
			_icon_pivot.add_child(disc)
			var rim := MeshInstance3D.new()
			var t := TorusMesh.new()
			t.inner_radius = 0.25
			t.outer_radius = 0.31
			rim.mesh = t
			rim.material_override = primary
			rim.rotation_degrees.x = 90.0
			_icon_pivot.add_child(rim)
			var hand := _box(Vector3(0.04, 0.18, 0.04), gold)
			hand.position = Vector3(0.0, 0.06, 0.05)
			_icon_pivot.add_child(hand)
		"compass":
			var ring := MeshInstance3D.new()
			var t := TorusMesh.new()
			t.inner_radius = 0.24
			t.outer_radius = 0.30
			ring.mesh = t
			ring.material_override = gold
			ring.rotation_degrees.x = 90.0
			_icon_pivot.add_child(ring)
			var needle_n := _box(Vector3(0.08, 0.36, 0.06), primary)
			needle_n.rotation_degrees.z = 25.0
			_icon_pivot.add_child(needle_n)
		"chest":
			var body := _box(Vector3(0.46, 0.26, 0.30), primary)
			body.position = Vector3(0.0, -0.08, 0.0)
			_icon_pivot.add_child(body)
			var lid := _cyl(0.15, 0.46, light)
			lid.rotation_degrees.z = 90.0
			lid.position = Vector3(0.0, 0.06, 0.0)
			_icon_pivot.add_child(lid)
			var lock := _box(Vector3(0.09, 0.11, 0.06), gold)
			lock.position = Vector3(0.0, 0.02, 0.16)
			_icon_pivot.add_child(lock)
		"flask":
			var bulb := _sphere(0.22, primary)
			bulb.position = Vector3(0.0, -0.10, 0.0)
			_icon_pivot.add_child(bulb)
			var neck := _cyl(0.08, 0.28, cream)
			neck.position = Vector3(0.0, 0.14, 0.0)
			_icon_pivot.add_child(neck)
			var lip := _cyl(0.11, 0.04, gold)
			lip.position = Vector3(0.0, 0.28, 0.0)
			_icon_pivot.add_child(lip)
		"swords":
			for sdir in [-1.0, 1.0]:
				var blade := _box(Vector3(0.07, 0.52, 0.04), cream)
				blade.rotation_degrees.z = sdir * 38.0
				_icon_pivot.add_child(blade)
				var guard := _box(Vector3(0.20, 0.05, 0.06), gold)
				guard.position = Vector3(sdir * 0.14, -0.16, 0.0)
				guard.rotation_degrees.z = sdir * 38.0
				_icon_pivot.add_child(guard)
		"family":
			var sizes := [0.22, 0.17, 0.14]
			var xs := [-0.20, 0.04, 0.22]
			for fi in range(3):
				var h := _sphere(sizes[fi] * 0.55, gold if fi == 1 else primary)
				h.position = Vector3(xs[fi], sizes[fi] * 0.7, 0.0)
				_icon_pivot.add_child(h)
				var b := _cyl(sizes[fi] * 0.45, sizes[fi] * 1.4, light if fi == 2 else primary)
				b.position = Vector3(xs[fi], -0.08, 0.0)
				_icon_pivot.add_child(b)
		_:
			# "multiply" (X sign for times-tables)
			for rot_z in [45.0, -45.0]:
				var bar := _box(Vector3(0.50, 0.12, 0.10), gold if rot_z > 0.0 else primary)
				bar.rotation_degrees.z = rot_z
				_icon_pivot.add_child(bar)


func _disable_shadow_casting_recursive(node: Node) -> void:
	if node is GeometryInstance3D:
		(node as GeometryInstance3D).cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	for child in node.get_children():
		_disable_shadow_casting_recursive(child)


func _make_awning_texture(c1: Color, c2: Color) -> ImageTexture:
	var img := Image.create(80, 16, false, Image.FORMAT_RGBA8)
	for y in range(16):
		for x in range(80):
			var stripe := (x / 16) % 2
			img.set_pixel(x, y, c1 if stripe == 0 else c2)
	return ImageTexture.create_from_image(img)


func _mat(color: Color, rough: float) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = rough
	return m


func _box(size: Vector3, mat: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var b := BoxMesh.new()
	b.size = size
	mi.mesh = b
	mi.material_override = mat
	return mi


func _cyl(radius: float, height: float, mat: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var c := CylinderMesh.new()
	c.top_radius = radius
	c.bottom_radius = radius
	c.height = height
	c.radial_segments = 12
	mi.mesh = c
	mi.material_override = mat
	return mi


func _sphere(radius: float, mat: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var s := SphereMesh.new()
	s.radius = radius
	s.height = radius * 2.0
	s.radial_segments = 14
	s.rings = 10
	mi.mesh = s
	mi.material_override = mat
	return mi
