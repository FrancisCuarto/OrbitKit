extends Node

func list_levels() -> Array:
	var levels = []
	var dir = Directory.new()
	if dir.open("res://levels") == OK:
		dir.list_dir_begin(true, true)
		var name = dir.get_next()
		while name != "":
			if name.ends_with(".tscn"):
				levels.append(name)
			name = dir.get_next()
		dir.list_dir_end()
	return levels

func go_to(level_name: String) -> void:
	get_tree().change_scene("res://levels/" + level_name)
