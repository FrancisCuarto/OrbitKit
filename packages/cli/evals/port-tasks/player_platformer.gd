extends KinematicBody2D

export var speed = 200.0
export var jump_force = 400.0
export var gravity = 900.0

var velocity = Vector2.ZERO
onready var sprite = $Sprite
onready var anim = $AnimationPlayer

func _physics_process(delta):
	velocity.y += gravity * delta
	var dir = Input.get_action_strength("ui_right") - Input.get_action_strength("ui_left")
	velocity.x = dir * speed
	if dir != 0:
		sprite.flip_h = dir < 0
	if is_on_floor() and Input.is_action_just_pressed("ui_accept"):
		velocity.y = -jump_force
	velocity = move_and_slide(velocity, Vector2.UP)
	anim.play("run" if abs(velocity.x) > 1 else "idle")
