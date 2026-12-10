@tool
extends EditorPlugin

## Registers VGSkillFrame as a main-screen tab of the editor (next to 2D, 3D, Script and AssetLib).

const PanelScript = preload("res://addons/vgskillframe/ui/vgskillframe_panel.gd")
const BridgeScript = preload("res://addons/vgskillframe/services/editor_bridge.gd")
const ICON_PATH = "res://addons/vgskillframe/icon.svg"

var _panel: PanelScript
var _bridge: BridgeScript

func _enter_tree() -> void:
	_bridge = BridgeScript.new()
	_bridge.name = "VGSkillFrameEditorBridge"
	add_child(_bridge)

	_panel = PanelScript.new()
	_panel.name = "VGSkillFrame"
	_panel.set_editor_plugin(self, _bridge)
	EditorInterface.get_editor_main_screen().add_child(_panel)
	_make_visible(false)

	scene_changed.connect(_on_scene_changed)
	scene_saved.connect(_on_scene_saved)
	_bridge.call_deferred("export_editor_state", EditorInterface)

func _exit_tree() -> void:
	if scene_changed.is_connected(_on_scene_changed):
		scene_changed.disconnect(_on_scene_changed)
	if scene_saved.is_connected(_on_scene_saved):
		scene_saved.disconnect(_on_scene_saved)
	if is_instance_valid(_panel):
		_panel.queue_free()
	_panel = null
	if is_instance_valid(_bridge):
		_bridge.queue_free()
	_bridge = null

func _has_main_screen() -> bool:
	return true

func _make_visible(visible: bool) -> void:
	if not _panel:
		return
	_panel.visible = visible  # the panel refreshes itself on NOTIFICATION_VISIBILITY_CHANGED

func _get_plugin_name() -> String:
	return "VGSkillFrame"

func _get_plugin_icon() -> Texture2D:
	# The SVG is imported by the editor on first load; fall back to a built-in icon until then.
	if ResourceLoader.exists(ICON_PATH):
		var tex := load(ICON_PATH) as Texture2D
		if tex:
			return tex
	return EditorInterface.get_editor_theme().get_icon("Node", "EditorIcons")

func _on_scene_changed(_scene_root: Node) -> void:
	_sync_scene()

func _on_scene_saved(_filepath: String) -> void:
	_sync_scene()

func _sync_scene() -> void:
	if _bridge:
		_bridge.export_editor_state(EditorInterface)
	if _panel and _panel.is_visible_in_tree():
		_panel.refresh_scene()
		_panel.refresh_overview()
