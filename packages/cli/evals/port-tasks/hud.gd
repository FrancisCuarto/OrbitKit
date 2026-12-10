extends CanvasLayer

onready var label = $Score
onready var tween = $Tween
var score = 0

func add_points(points):
	score += points
	label.text = "Score: %d" % score
	tween.interpolate_property(label, "rect_scale", Vector2(1.4, 1.4), Vector2.ONE, 0.25, Tween.TRANS_BACK, Tween.EASE_OUT)
	tween.start()

func _on_Button_pressed():
	get_tree().paused = not get_tree().paused
	$PauseLabel.visible = get_tree().paused
	OS.window_fullscreen = false
