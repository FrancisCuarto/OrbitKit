extends Node

signal health_changed(value)
signal died

export var max_health = 100
var health = 100 setget set_health

func set_health(value):
	health = clamp(value, 0, max_health)
	emit_signal("health_changed", health)
	if health == 0:
		emit_signal("died")

func damage(amount):
	self.health -= amount
