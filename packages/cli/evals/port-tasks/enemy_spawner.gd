extends Node2D

export(PackedScene) var enemy_scene
export var interval = 2.0

func _ready():
	randomize()
	$Timer.wait_time = interval
	$Timer.connect("timeout", self, "_on_timeout")
	$Timer.start()

func _on_timeout():
	var enemy = enemy_scene.instance()
	enemy.position = Vector2(rand_range(0, 1024), -32)
	add_child(enemy)
	yield(get_tree().create_timer(0.1), "timeout")
	emit_signal("spawned", enemy)

signal spawned(enemy)
