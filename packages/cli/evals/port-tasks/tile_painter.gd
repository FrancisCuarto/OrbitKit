tool
extends TileMap

export var width = 16
export var height = 9

func _ready():
	paint()

func paint():
	clear()
	for x in range(width):
		for y in range(height):
			var border = x == 0 or y == 0 or x == width - 1 or y == height - 1
			set_cellv(Vector2(x, y), 1 if border else 0)
	update_bitmask_region()
