extends Spatial

export(NodePath) var target_path
export var smoothing = 5.0
var target: Spatial

func _ready():
	target = get_node(target_path)

func _process(delta):
	if target == null:
		return
	var goal = target.global_transform.origin + Vector3(0, 4, 8)
	global_transform.origin = global_transform.origin.linear_interpolate(goal, smoothing * delta)
	look_at(target.global_transform.origin, Vector3.UP)
