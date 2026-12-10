extends Node

const SAVE_PATH = "user://save.json"

func save_game(data: Dictionary) -> void:
	var file = File.new()
	file.open(SAVE_PATH, File.WRITE)
	file.store_string(to_json(data))
	file.close()

func load_game() -> Dictionary:
	var file = File.new()
	if not file.file_exists(SAVE_PATH):
		return {}
	file.open(SAVE_PATH, File.READ)
	var data = parse_json(file.get_as_text())
	file.close()
	return data if typeof(data) == TYPE_DICTIONARY else {}
