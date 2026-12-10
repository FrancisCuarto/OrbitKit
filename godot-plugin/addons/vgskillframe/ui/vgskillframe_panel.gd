@tool
extends Control

## Full-screen VGSkillFrame dashboard shown as an editor main-screen tab.

const CATALOG_PATH = "res://.devdock/catalog.json"
const MCP_CONFIG_PATH = "res://.mcp.json"
const MCP_USAGE_PATH = "res://.devdock/mcp-usage.jsonl"
const SKILLS_DIR = "res://.agents/skills"
const EDITOR_STATE_PATH = "res://.devdock/editor_state.json"
const TELEMETRY_DIR = "res://.devdock/telemetry"
const LAST_FLIGHT_PATH = "res://.devdock/telemetry/last_flight.json"
const FLIGHT_LOG_PATH = "res://.devdock/telemetry/flight_log.jsonl"
const PLUGIN_CFG_PATH = "res://addons/vgskillframe/plugin.cfg"

const C_ACCENT = Color(0.36, 0.64, 0.85)
const C_OK = Color(0.30, 0.82, 0.55)
const C_WARN = Color(0.95, 0.70, 0.25)
const C_ERR = Color(0.95, 0.42, 0.40)
const C_MUTED = Color(0.62, 0.67, 0.74)

const PAGES = [
	{"id": "overview", "title": "Overview", "icon": "Grid"},
	{"id": "skills", "title": "AI Skills", "icon": "Script"},
	{"id": "mcp", "title": "MCP Servers", "icon": "Signals"},
	{"id": "scene", "title": "Scene", "icon": "PackedScene"},
	{"id": "blackbox", "title": "Blackbox", "icon": "Debug"},
	{"id": "doctor", "title": "Doctor", "icon": "StatusSuccess"},
]

var _plugin: EditorPlugin
var _bridge  # editor_bridge.gd instance (untyped: duck-typed call)
var _built := false

var _pages: Dictionary = {}
var _nav_buttons: Dictionary = {}
var _status_label: Label
var _footer_label: Label

var _overview_cards: HFlowContainer
var _skills_flow: HFlowContainer
var _skills_filter: LineEdit
var _mcp_flow: HFlowContainer
var _scene_header: Label
var _scene_tree: Tree
var _blackbox_summary: VBoxContainer
var _blackbox_events: Tree
var _doctor_list: VBoxContainer

func set_editor_plugin(plugin: EditorPlugin, bridge: Node) -> void:
	_plugin = plugin
	_bridge = bridge

func _ready() -> void:
	size_flags_horizontal = Control.SIZE_EXPAND_FILL
	size_flags_vertical = Control.SIZE_EXPAND_FILL
	# Keep our own wording: otherwise the editor translates some strings (e.g. "Overview") and not others.
	auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	_build_ui()
	_show_page("overview")

## Refresh whenever the tab is actually shown. Godot 4.3–4.7 toggle us through _make_visible(),
## while 4.8+ shows/hides a wrapper dock instead, so listening here works on both.
func _notification(what: int) -> void:
	if what == NOTIFICATION_VISIBILITY_CHANGED and _built and is_visible_in_tree():
		refresh_all.call_deferred()

# ---------------------------------------------------------------- layout

func _build_ui() -> void:
	if _built:
		return
	_built = true

	var margin := MarginContainer.new()
	margin.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	for side in ["left", "right", "top", "bottom"]:
		margin.add_theme_constant_override("margin_" + side, 12)
	add_child(margin)

	var root := VBoxContainer.new()
	root.add_theme_constant_override("separation", 10)
	margin.add_child(root)

	root.add_child(_build_header())

	var split := HSplitContainer.new()
	split.size_flags_vertical = Control.SIZE_EXPAND_FILL
	root.add_child(split)
	split.add_child(_build_sidebar())

	var stack := MarginContainer.new()
	stack.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	stack.add_theme_constant_override("margin_left", 8)
	split.add_child(stack)

	_pages["overview"] = _build_overview_page()
	_pages["skills"] = _build_skills_page()
	_pages["mcp"] = _build_mcp_page()
	_pages["scene"] = _build_scene_page()
	_pages["blackbox"] = _build_blackbox_page()
	_pages["doctor"] = _build_doctor_page()
	for id in _pages:
		stack.add_child(_pages[id])

	_footer_label = _muted("Ready.")
	root.add_child(_footer_label)

func _build_header() -> Control:
	var header := HBoxContainer.new()
	header.add_theme_constant_override("separation", 10)

	var title := Label.new()
	title.text = "VGSkillFrame"
	title.add_theme_font_size_override("font_size", 20)
	title.add_theme_color_override("font_color", C_ACCENT)
	header.add_child(title)

	var ver := _muted("v" + _plugin_version())
	header.add_child(ver)

	var spacer := Control.new()
	spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	header.add_child(spacer)

	_status_label = Label.new()
	_status_label.add_theme_color_override("font_color", C_OK)
	header.add_child(_status_label)

	var refresh := Button.new()
	refresh.text = "Refresh"
	refresh.icon = _icon("Reload")
	refresh.pressed.connect(refresh_all)
	header.add_child(refresh)
	return header

func _build_sidebar() -> Control:
	var side := VBoxContainer.new()
	side.custom_minimum_size = Vector2(190, 0)
	side.add_theme_constant_override("separation", 2)
	var group := ButtonGroup.new()
	for page in PAGES:
		var b := Button.new()
		b.text = "  " + page["title"]
		b.icon = _icon(page["icon"])
		b.toggle_mode = true
		b.button_group = group
		b.flat = true
		b.alignment = HORIZONTAL_ALIGNMENT_LEFT
		b.custom_minimum_size = Vector2(0, 34)
		var id: String = page["id"]
		b.pressed.connect(func(): _show_page(id))
		side.add_child(b)
		_nav_buttons[id] = b
	return side

func _show_page(id: String) -> void:
	for key in _pages:
		_pages[key].visible = key == id
	if _nav_buttons.has(id):
		_nav_buttons[id].button_pressed = true

func _page(title: String, subtitle: String) -> VBoxContainer:
	var page := VBoxContainer.new()
	page.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	page.size_flags_vertical = Control.SIZE_EXPAND_FILL
	page.add_theme_constant_override("separation", 8)
	var h := Label.new()
	h.text = title
	h.add_theme_font_size_override("font_size", 18)
	page.add_child(h)
	var s := _muted(subtitle)
	s.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	page.add_child(s)
	return page

func _scrolling_flow(page: VBoxContainer) -> HFlowContainer:
	var scroll := ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	var flow := HFlowContainer.new()
	flow.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	flow.add_theme_constant_override("h_separation", 10)
	flow.add_theme_constant_override("v_separation", 10)
	scroll.add_child(flow)
	page.add_child(scroll)
	return flow

func _build_overview_page() -> Control:
	var page := _page("Overview", "Health of the AI tooling in this project at a glance.")
	_overview_cards = _scrolling_flow(page)
	return page

func _build_skills_page() -> Control:
	var page := _page("AI Skills", "Curated skills installed into .agents/skills and .claude/skills for your coding agents.")
	_skills_filter = LineEdit.new()
	_skills_filter.placeholder_text = "Filter skills…"
	_skills_filter.right_icon = _icon("Search")
	_skills_filter.clear_button_enabled = true
	_skills_filter.text_changed.connect(func(_t): refresh_skills())
	page.add_child(_skills_filter)
	_skills_flow = _scrolling_flow(page)
	return page

func _build_mcp_page() -> Control:
	var page := _page("MCP Servers", "Model Context Protocol servers written to res://.mcp.json.")
	_mcp_flow = _scrolling_flow(page)
	return page

func _build_scene_page() -> Control:
	var page := _page("Scene", "Live hierarchy of the edited scene, exported to .devdock/editor_state.json for AI agents.")
	var bar := HBoxContainer.new()
	_scene_header = Label.new()
	_scene_header.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	bar.add_child(_scene_header)
	var snap := Button.new()
	snap.text = "Export snapshot"
	snap.icon = _icon("Save")
	snap.pressed.connect(func():
		refresh_scene()
		_set_footer("Scene snapshot exported to " + EDITOR_STATE_PATH))
	bar.add_child(snap)
	page.add_child(bar)

	_scene_tree = Tree.new()
	_scene_tree.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_scene_tree.columns = 3
	_scene_tree.column_titles_visible = true
	_scene_tree.set_column_title(0, "Node")
	_scene_tree.set_column_title(1, "Type")
	_scene_tree.set_column_title(2, "Script")
	_scene_tree.set_column_expand_ratio(0, 2)
	page.add_child(_scene_tree)
	return page

func _build_blackbox_page() -> Control:
	var page := _page("Blackbox", "Flight recorder: the last run of your game, crashes and the inputs that led to them.")
	var bar := HBoxContainer.new()
	var spacer := Control.new()
	spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	bar.add_child(spacer)
	var open := Button.new()
	open.text = "Open telemetry folder"
	open.icon = _icon("Folder")
	open.pressed.connect(func():
		if not DirAccess.dir_exists_absolute(TELEMETRY_DIR):
			DirAccess.make_dir_recursive_absolute(TELEMETRY_DIR)
		OS.shell_open(ProjectSettings.globalize_path(TELEMETRY_DIR)))
	bar.add_child(open)
	page.add_child(bar)

	_blackbox_summary = VBoxContainer.new()
	page.add_child(_blackbox_summary)

	page.add_child(_muted("Recent events"))
	_blackbox_events = Tree.new()
	_blackbox_events.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_blackbox_events.hide_root = true
	_blackbox_events.columns = 3
	_blackbox_events.column_titles_visible = true
	_blackbox_events.set_column_title(0, "Time")
	_blackbox_events.set_column_title(1, "Type")
	_blackbox_events.set_column_title(2, "Action")
	page.add_child(_blackbox_events)
	return page

func _build_doctor_page() -> Control:
	var page := _page("Doctor", "Checks that your agents have everything they need.")
	var scroll := ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_doctor_list = VBoxContainer.new()
	_doctor_list.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_doctor_list.add_theme_constant_override("separation", 8)
	scroll.add_child(_doctor_list)
	page.add_child(scroll)
	return page

# ---------------------------------------------------------------- refresh

func refresh_all() -> void:
	if not _built:
		return
	refresh_scene()
	refresh_skills()
	refresh_mcp()
	refresh_blackbox()
	refresh_doctor()
	refresh_overview()
	_set_footer("Synced at " + Time.get_time_string_from_system())

func refresh_overview() -> void:
	if not _overview_cards:
		return
	_clear(_overview_cards)
	var catalog := _load_catalog()
	var installed := _installed_skills()
	var total_skills: int = max(installed.size(), (catalog.get("skills", []) as Array).size())
	var mcp_count: int = (_read_json(MCP_CONFIG_PATH).get("mcpServers", {}) as Dictionary).size()
	var state := _read_json(EDITOR_STATE_PATH)
	var scene: Dictionary = state.get("active_scene", {})
	var flight := _read_json(LAST_FLIGHT_PATH)
	var incidents: Array = flight.get("incidents", [])
	var ver := Engine.get_version_info()

	_overview_cards.add_child(_stat_card("Godot", "%s.%s" % [ver.get("major", 4), ver.get("minor", 0)], str(ver.get("status", "")), C_ACCENT, "skills"))
	_overview_cards.add_child(_stat_card("AI Skills", "%d / %d" % [installed.size(), total_skills], "installed", C_OK if installed.size() > 0 else C_WARN, "skills"))
	_overview_cards.add_child(_stat_card("MCP servers", str(mcp_count), "configured in .mcp.json", C_OK if mcp_count > 0 else C_WARN, "mcp"))
	_overview_cards.add_child(_stat_card("Scene nodes", str(int(scene.get("node_count", 0))), str(scene.get("scene_file_path", "no scene open")).get_file(), C_ACCENT, "scene"))
	if flight.is_empty():
		_overview_cards.add_child(_stat_card("Last run", "—", "no flight recorded yet", C_MUTED, "blackbox"))
	else:
		var crashed: bool = flight.get("status", "ok") == "crashed"
		_overview_cards.add_child(_stat_card("Last run", "CRASHED" if crashed else "OK", "%d incident(s)" % incidents.size(), C_ERR if crashed else C_OK, "blackbox"))
	var issues := _doctor_items().filter(func(i): return not i["ok"]).size()
	_overview_cards.add_child(_stat_card("Doctor", "All good" if issues == 0 else "%d issue(s)" % issues, "environment checks", C_OK if issues == 0 else C_WARN, "doctor"))

	if _status_label:
		_status_label.text = "● Healthy" if issues == 0 else "● %d issue(s)" % issues
		_status_label.add_theme_color_override("font_color", C_OK if issues == 0 else C_WARN)

func refresh_skills() -> void:
	if not _skills_flow:
		return
	_clear(_skills_flow)
	var installed := _installed_skills()
	var skills: Array = _load_catalog().get("skills", [])
	if skills.is_empty():
		# No catalog cached locally: still show what is installed.
		for id in installed:
			var meta := _read_json(SKILLS_DIR + "/" + id + "/skill.json")
			skills.append({"id": id, "version": installed[id], "description": str(meta.get("description", "Installed locally."))})
	if skills.is_empty():
		_skills_flow.add_child(_muted("No skills found. Run `vgskillframe init` in this project or sync the catalog."))
		return
	var needle := _skills_filter.text.strip_edges().to_lower() if _skills_filter else ""
	for s in skills:
		var id := str(s.get("id", ""))
		var desc := str(s.get("description", ""))
		if needle != "" and not (id.to_lower().contains(needle) or desc.to_lower().contains(needle)):
			continue
		var is_inst := installed.has(id)
		var card := _card()
		var box: VBoxContainer = card.get_child(0)
		var row := HBoxContainer.new()
		var name_lbl := Label.new()
		name_lbl.text = id
		name_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		name_lbl.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		row.add_child(name_lbl)
		row.add_child(_badge("Installed" if is_inst else "Available", C_OK if is_inst else C_MUTED))
		box.add_child(row)
		box.add_child(_muted("v" + str(s.get("version", "1.0.0"))))
		var d := Label.new()
		d.text = desc
		d.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		d.size_flags_vertical = Control.SIZE_EXPAND_FILL
		box.add_child(d)
		if s.has("systemPrompt"):
			var btn := Button.new()
			btn.text = "Reinstall" if is_inst else "Install"
			btn.pressed.connect(func(): _install_skill_from_catalog(s))
			box.add_child(btn)
		_skills_flow.add_child(card)

func refresh_mcp() -> void:
	if not _mcp_flow:
		return
	_clear(_mcp_flow)
	var active: Dictionary = _read_json(MCP_CONFIG_PATH).get("mcpServers", {})
	var servers: Array = _load_catalog().get("mcpServers", [])
	if servers.is_empty():
		for id in active:
			servers.append({"id": id, "name": id, "description": "Configured in .mcp.json."})
	if servers.is_empty():
		_mcp_flow.add_child(_muted("No MCP servers configured. Try `vgskillframe mcp add ctx7`."))
		return
	for srv in servers:
		var id := str(srv.get("id", ""))
		var is_active := active.has(id)
		var card := _card()
		var box: VBoxContainer = card.get_child(0)
		var row := HBoxContainer.new()
		var name_lbl := Label.new()
		name_lbl.text = str(srv.get("name", id))
		name_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.add_child(name_lbl)
		row.add_child(_badge("Active" if is_active else "Inactive", C_OK if is_active else C_MUTED))
		box.add_child(row)
		box.add_child(_muted(id))
		var d := Label.new()
		d.text = str(srv.get("description", ""))
		d.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		d.size_flags_vertical = Control.SIZE_EXPAND_FILL
		box.add_child(d)
		if srv.has("command") or is_active:
			var btn := Button.new()
			btn.text = "Disable" if is_active else "Enable"
			btn.pressed.connect(func(): _toggle_mcp_server(srv, not is_active))
			box.add_child(btn)
		_mcp_flow.add_child(card)
	_mcp_flow.add_child(_mcp_usage_card())

## Usage of the vgskillframe MCP tools, from the local log the server writes (.devdock/mcp-usage.jsonl).
func _mcp_usage() -> Dictionary:
	var out := {"total": 0, "tools": {}, "last": ""}
	var f := FileAccess.open(MCP_USAGE_PATH, FileAccess.READ)
	if f == null:
		return out
	while not f.eof_reached():
		var line := f.get_line()
		if line.strip_edges().is_empty():
			continue
		var rec = JSON.parse_string(line)
		if not (rec is Dictionary):
			continue
		var tool := str(rec.get("tool", "?"))
		if not out["tools"].has(tool):
			out["tools"][tool] = {"calls": 0, "errors": 0, "ms": 0}
		var t: Dictionary = out["tools"][tool]
		t["calls"] += 1
		t["ms"] += int(rec.get("ms", 0))
		if not bool(rec.get("ok", true)):
			t["errors"] += 1
		out["total"] += 1
		out["last"] = str(rec.get("t", ""))
	return out

func _mcp_usage_card() -> Control:
	var usage := _mcp_usage()
	var card := _card(Vector2(680, 150))
	var box: VBoxContainer = card.get_child(0)
	var row := HBoxContainer.new()
	var title := Label.new()
	title.text = "Agent tool usage"
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(title)
	row.add_child(_badge("%d calls" % int(usage["total"]), C_OK if int(usage["total"]) > 0 else C_MUTED))
	box.add_child(row)
	if int(usage["total"]) == 0:
		var hint := _muted("No calls yet. When your AI agent uses the vgskillframe MCP server here, each tool call is logged locally in .devdock/mcp-usage.jsonl.")
		hint.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		box.add_child(hint)
		return card
	var grid := GridContainer.new()
	grid.columns = 4
	grid.add_theme_constant_override("h_separation", 24)
	for header in ["Tool", "Calls", "Errors", "Avg ms"]:
		grid.add_child(_muted(header))
	var tools: Dictionary = usage["tools"]
	var names := tools.keys()
	names.sort_custom(func(a, b): return int(tools[a]["calls"]) > int(tools[b]["calls"]))
	for n in names:
		var t: Dictionary = tools[n]
		var name_lbl := Label.new()
		name_lbl.text = str(n)
		grid.add_child(name_lbl)
		var calls_lbl := Label.new()
		calls_lbl.text = str(int(t["calls"]))
		grid.add_child(calls_lbl)
		var err_lbl := Label.new()
		err_lbl.text = str(int(t["errors"]))
		if int(t["errors"]) > 0:
			err_lbl.add_theme_color_override("font_color", C_WARN)
		grid.add_child(err_lbl)
		var ms_lbl := Label.new()
		ms_lbl.text = str(roundi(float(t["ms"]) / maxf(1.0, float(t["calls"]))))
		grid.add_child(ms_lbl)
	box.add_child(grid)
	box.add_child(_muted("Last call: %s UTC · details: vgskillframe mcp stats" % str(usage["last"]).substr(0, 19).replace("T", " ")))
	return card

func refresh_scene() -> void:
	if not _scene_tree:
		return
	var state: Dictionary = {}
	if _bridge:
		state = _bridge.export_editor_state(EditorInterface)
	var scene: Dictionary = state.get("active_scene", {})
	_scene_tree.clear()
	if not scene.get("has_active_scene", false):
		_scene_header.text = "No scene open. Open any .tscn to see its hierarchy here."
		return
	_scene_header.text = "%s  —  %d node(s)" % [str(scene.get("scene_file_path", "(unsaved)")), int(scene.get("node_count", 0))]
	var parents: Array[TreeItem] = []
	for n in scene.get("nodes", []):
		var depth := int(n.get("depth", 0))
		parents.resize(depth)
		var parent: TreeItem = parents[depth - 1] if depth > 0 and parents[depth - 1] else null
		var item := _scene_tree.create_item(parent)
		var type := str(n.get("type", ""))
		item.set_text(0, str(n.get("name", "")))
		var type_icon := _icon(type)
		if type_icon:
			item.set_icon(0, type_icon)
		item.set_text(1, type)
		item.set_custom_color(1, C_MUTED)
		item.set_text(2, str(n.get("script", "")).get_file())
		item.set_custom_color(2, C_ACCENT)
		parents.append(item)

func refresh_blackbox() -> void:
	if not _blackbox_summary:
		return
	_clear(_blackbox_summary)
	_blackbox_events.clear()
	var flight := _read_json(LAST_FLIGHT_PATH)
	if flight.is_empty():
		_blackbox_summary.add_child(_muted("No flight recorded yet. Run your game with `vgskillframe record` to capture one."))
		return
	var crashed: bool = flight.get("status", "ok") == "crashed"
	var head := HBoxContainer.new()
	head.add_child(_badge("CRASHED" if crashed else "OK", C_ERR if crashed else C_OK))
	head.add_child(_muted("  %s → %s   ·   Godot %s" % [flight.get("startedAt", "?"), flight.get("endedAt", "?"), flight.get("godotVersion", "?")]))
	_blackbox_summary.add_child(head)

	for inc in flight.get("incidents", []):
		var card := _card(Vector2(0, 0))
		card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var box: VBoxContainer = card.get_child(0)
		var t := Label.new()
		t.text = "%s: %s" % [inc.get("errorType", "Error"), inc.get("errorMessage", "")]
		t.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		t.add_theme_color_override("font_color", C_ERR)
		box.add_child(t)
		if inc.has("sourceFile"):
			box.add_child(_muted("%s:%d" % [inc.get("sourceFile"), int(inc.get("sourceLine", 0))]))
		_blackbox_summary.add_child(card)

	var root := _blackbox_events.create_item()
	var events: Array = flight.get("recentEvents", [])
	for i in range(events.size() - 1, -1, -1):
		var e: Dictionary = events[i]
		var item := _blackbox_events.create_item(root)
		item.set_text(0, str(e.get("timestamp", "")).get_slice("T", 1))
		item.set_text(1, str(e.get("type", "")))
		item.set_text(2, str(e.get("action", "")))
		if e.get("type", "") == "error":
			item.set_custom_color(1, C_ERR)

func refresh_doctor() -> void:
	if not _doctor_list:
		return
	_clear(_doctor_list)
	for item in _doctor_items():
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 8)
		var ic := TextureRect.new()
		ic.texture = _icon("StatusSuccess" if item["ok"] else "StatusWarning")
		ic.stretch_mode = TextureRect.STRETCH_KEEP_CENTERED
		row.add_child(ic)
		var name_lbl := Label.new()
		name_lbl.text = item["name"]
		name_lbl.custom_minimum_size = Vector2(220, 0)
		row.add_child(name_lbl)
		var msg := _muted(item["msg"])
		msg.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		msg.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.add_child(msg)
		_doctor_list.add_child(row)

func _doctor_items() -> Array:
	var ver := Engine.get_version_info()
	var skills := _installed_skills().size()
	var mcp: int = (_read_json(MCP_CONFIG_PATH).get("mcpServers", {}) as Dictionary).size()
	return [
		{"name": "Godot Engine", "ok": int(ver.get("major", 0)) >= 4, "msg": "Godot %s.%s.%s" % [ver.get("major", 4), ver.get("minor", 0), ver.get("patch", 0)]},
		{"name": "Editor plugin", "ok": true, "msg": "Active (%s)" % PLUGIN_CFG_PATH},
		{"name": "AI skills", "ok": skills > 0, "msg": "%d skill(s) in .agents/skills" % skills},
		{"name": "MCP configuration", "ok": mcp > 0, "msg": "%d server(s) in .mcp.json" % mcp},
		{"name": "Live scene bridge", "ok": FileAccess.file_exists(EDITOR_STATE_PATH), "msg": "Editor state exported to " + EDITOR_STATE_PATH},
	]

# ---------------------------------------------------------------- actions

func _install_skill_from_catalog(skill: Dictionary) -> void:
	var skill_id := str(skill.get("id", ""))
	if skill_id.is_empty():
		return
	for t in ["res://.agents/skills/" + skill_id, "res://.claude/skills/" + skill_id]:
		DirAccess.make_dir_recursive_absolute(t)
		var md := "---\nname: %s\nid: %s\nversion: %s\ndescription: %s\n---\n\n%s\n" % [
			str(skill.get("name", skill_id)), skill_id, str(skill.get("version", "1.0.0")),
			str(skill.get("description", "")), str(skill.get("systemPrompt", ""))]
		_write_text(t + "/SKILL.md", md)
		_write_text(t + "/skill.json", JSON.stringify({
			"id": skill_id, "name": str(skill.get("name", skill_id)),
			"version": str(skill.get("version", "1.0.0")),
			"updated_at": Time.get_datetime_string_from_system(true)}, "\t"))
	_set_footer("Installed skill: " + skill_id)
	refresh_all()

func _toggle_mcp_server(srv: Dictionary, enable: bool) -> void:
	var srv_id := str(srv.get("id", ""))
	if srv_id.is_empty():
		return
	var cfg := _read_json(MCP_CONFIG_PATH)
	if not (cfg.get("mcpServers") is Dictionary):
		cfg["mcpServers"] = {}
	if enable:
		var entry := {"command": str(srv.get("command", "npx")), "args": srv.get("args", [])}
		if srv.get("env") is Dictionary:
			entry["env"] = srv["env"]
		cfg["mcpServers"][srv_id] = entry
	else:
		cfg["mcpServers"].erase(srv_id)
	_write_text(MCP_CONFIG_PATH, JSON.stringify(cfg, "\t"))
	_set_footer(("Enabled MCP server: " if enable else "Removed MCP server: ") + srv_id)
	refresh_all()

# ---------------------------------------------------------------- data helpers

func _read_json(path: String) -> Dictionary:
	if not FileAccess.file_exists(path):
		return {}
	var text := FileAccess.get_file_as_string(path)
	var data = JSON.parse_string(text)
	return data if data is Dictionary else {}

func _write_text(path: String, text: String) -> void:
	var f := FileAccess.open(path, FileAccess.WRITE)
	if f:
		f.store_string(text)
		f.close()

func _load_catalog() -> Dictionary:
	var c := _read_json(CATALOG_PATH)
	return c if not c.is_empty() else {"skills": [], "mcpServers": []}

func _installed_skills() -> Dictionary:
	var out: Dictionary = {}
	var dir := DirAccess.open(SKILLS_DIR)
	if not dir:
		return out
	for entry in dir.get_directories():
		if entry.begins_with("."):
			continue
		var meta := _read_json(SKILLS_DIR + "/" + entry + "/skill.json")
		out[entry] = str(meta.get("version", "installed"))
	return out

func _plugin_version() -> String:
	var cfg := ConfigFile.new()
	return str(cfg.get_value("plugin", "version", "?")) if cfg.load(PLUGIN_CFG_PATH) == OK else "?"

# ---------------------------------------------------------------- ui helpers

func _icon(icon_name: String) -> Texture2D:
	var et := EditorInterface.get_editor_theme()
	return et.get_icon(icon_name, "EditorIcons") if et and et.has_icon(icon_name, "EditorIcons") else null

func _muted(text: String) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_color_override("font_color", C_MUTED)
	return l

func _badge(text: String, color: Color) -> Label:
	var l := Label.new()
	l.text = " " + text + " "
	l.add_theme_color_override("font_color", color)
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(color, 0.14)
	sb.set_corner_radius_all(4)
	sb.content_margin_left = 4
	sb.content_margin_right = 4
	l.add_theme_stylebox_override("normal", sb)
	return l

## Card = PanelContainer > VBoxContainer. Semi-transparent so it works on dark and light editor themes.
func _card(min_size := Vector2(330, 150)) -> PanelContainer:
	var p := PanelContainer.new()
	p.custom_minimum_size = min_size
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(1, 1, 1, 0.04)
	sb.border_color = Color(1, 1, 1, 0.09)
	sb.set_border_width_all(1)
	sb.set_corner_radius_all(6)
	sb.set_content_margin_all(12)
	p.add_theme_stylebox_override("panel", sb)
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 6)
	p.add_child(box)
	return p

func _stat_card(label: String, value: String, hint: String, color: Color, target_page: String) -> Control:
	var card := _card(Vector2(220, 110))
	var box: VBoxContainer = card.get_child(0)
	box.add_child(_muted(label.to_upper()))
	var v := Label.new()
	v.text = value
	v.add_theme_font_size_override("font_size", 26)
	v.add_theme_color_override("font_color", color)
	box.add_child(v)
	var h := _muted(hint)
	h.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	box.add_child(h)
	card.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	card.tooltip_text = "Open " + target_page
	card.gui_input.connect(func(ev: InputEvent):
		if ev is InputEventMouseButton and ev.pressed and ev.button_index == MOUSE_BUTTON_LEFT:
			_show_page(target_page))
	return card

func _clear(node: Node) -> void:
	for c in node.get_children():
		node.remove_child(c)
		c.queue_free()

func _set_footer(msg: String) -> void:
	if _footer_label:
		_footer_label.text = msg
