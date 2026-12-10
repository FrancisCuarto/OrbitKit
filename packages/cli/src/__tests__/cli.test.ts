import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { scanForGodotProjects, inspectProject } from '../core/scanner.js';
import { installSkill, checkSkillUpdates, CURATED_SKILLS } from '../core/skillsManager.js';
import { installMcpServer, listConfiguredMcpServers } from '../core/mcpManager.js';
import {
  installGodotPlugin,
  uninstallGodotPlugin,
  getGodotPluginStatus,
  enablePluginInProjectGodot
} from '../core/pluginManager.js';
import { runSystemDiagnostics } from '../core/doctor.js';
import { startGuiServer } from '../ui/server.js';
import { renderGuiHtml } from '../ui/html.js';
import { compareSemver, getCurrentCliVersion } from '../core/selfUpdater.js';

describe('DevDock CLI Core Engine', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'devdock-test-'));
    // Create mock project.godot
    await fs.writeFile(
      path.join(tempDir, 'project.godot'),
      'config_version=5\n\n[application]\nconfig/name="Test Godot Game"\nconfig/features=PackedStringArray("4.3", "Forward Plus")\n'
    );
  });

  afterEach(async () => {
    try {
      await fs.rm(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore
    }
  });

  it('scans and inspects a Godot project correctly', async () => {
    const proj = await inspectProject(tempDir);
    expect(proj.name).toBe('Test Godot Game');
    expect(proj.godotFeatures).toContain('4.3');
    expect(proj.installedSkills.length).toBe(0);

    const parentDir = path.dirname(tempDir);
    const discovered = await scanForGodotProjects(parentDir, 2);
    expect(discovered.some((p) => p.projectPath === tempDir)).toBe(true);
  });

  it('installs AI skills into both .agents/skills and .claude/skills', async () => {
    const res = await installSkill(tempDir, 'gdscript-architect');
    expect(res.success).toBe(true);

    const agentSkillPath = path.join(tempDir, '.agents', 'skills', 'gdscript-architect', 'SKILL.md');
    const claudeSkillPath = path.join(tempDir, '.claude', 'skills', 'gdscript-architect', 'SKILL.md');

    const agentExists = await fs.access(agentSkillPath).then(() => true).catch(() => false);
    const claudeExists = await fs.access(claudeSkillPath).then(() => true).catch(() => false);

    expect(agentExists).toBe(true);
    expect(claudeExists).toBe(true);

    const content = await fs.readFile(agentSkillPath, 'utf8');
    expect(content).toContain('GDScript 4 Architect Skill');
  });

  it('detects available skill updates when versions differ', async () => {
    await installSkill(tempDir, 'gdscript-architect');

    // Simulate an older version installed
    const metaFile = path.join(tempDir, '.agents', 'skills', 'gdscript-architect', 'skill.json');
    await fs.writeFile(metaFile, JSON.stringify({ version: '1.0.0' }));

    const updates = await checkSkillUpdates(tempDir);
    expect(updates.length).toBe(1);
    expect(updates[0].skillId).toBe('gdscript-architect');
    expect(updates[0].currentVersion).toBe('1.0.0');
    const matched = CURATED_SKILLS.find((s) => s.id === 'gdscript-architect');
    expect(updates[0].latestVersion).toBe(matched?.version);
  });

  it('configures Godot MCP servers in .mcp.json', async () => {
    const res = await installMcpServer(tempDir, 'vgskillframe');
    expect(res.success).toBe(true);

    const configured = await listConfiguredMcpServers(tempDir);
    expect(configured).toContain('vgskillframe');

    const mcpRaw = await fs.readFile(path.join(tempDir, '.mcp.json'), 'utf8');
    const mcpJson = JSON.parse(mcpRaw);
    expect(mcpJson.mcpServers['vgskillframe'].command).toBe('npx');
    expect(mcpJson.mcpServers['vgskillframe'].args).toEqual(['-y', '@francisiv/vgskillframe@latest', 'mcp', 'serve']);
  });

  it('runs system diagnostics without throwing', async () => {
    const diag = await runSystemDiagnostics(tempDir);
    expect(diag.length).toBeGreaterThanOrEqual(3);
    const nodeDiag = diag.find((d) => d.name === 'Node.js Runtime');
    expect(nodeDiag?.status).toBe('ok');
  });

  it('renders GUI HTML containing brand and interactive sections', () => {
    const html = renderGuiHtml();
    expect(html).toContain('VGSkillFrame GUI');
    expect(html).toContain('AI Skills');
    expect(html).toContain('Servidores MCP');
    expect(html).toContain('Doctor');
    expect(html).toContain('Comandos CLI');
  });

  it('starts GUI server, serves HTML and handles REST API requests', async () => {
    const gui = await startGuiServer({
      port: 5678,
      dir: tempDir,
      openBrowser: false
    });

    try {
      // The server falls back to the next free port when the preferred one is busy (e.g. a running `vgskillframe gui`).
      expect(gui.port).toBeGreaterThanOrEqual(5678);
      expect(gui.url).toBe(`http://localhost:${gui.port}`);

      // Test GET /
      const resHtml = await fetch(gui.url);
      expect(resHtml.status).toBe(200);
      const textHtml = await resHtml.text();
      expect(textHtml).toContain('VGSkillFrame GUI');

      // Test GET /api/commands
      const resCmds = await fetch(`${gui.url}/api/commands`);
      const dataCmds = (await resCmds.json()) as any;
      expect(dataCmds.success).toBe(true);
      expect(dataCmds.commands.length).toBeGreaterThan(5);
      expect(dataCmds.commands.some((c: any) => c.command.includes('ui'))).toBe(true);

      // Test GET /api/status
      const resStatus = await fetch(`${gui.url}/api/status`);
      const dataStatus = (await resStatus.json()) as any;
      expect(dataStatus.success).toBe(true);
      expect(dataStatus.nodeVersion).toBe(process.version);

      // Test GET /api/skills
      const resSkills = await fetch(`${gui.url}/api/skills?dir=${encodeURIComponent(tempDir)}`);
      const dataSkills = (await resSkills.json()) as any;
      expect(dataSkills.success).toBe(true);
      expect(dataSkills.skills.length).toBeGreaterThan(0);

      // Test POST /api/skills/install
      const resInstallSkill = await fetch(`${gui.url}/api/skills/install`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectDir: tempDir, skillId: 'godot4-syntax-guardian' })
      });
      const dataInstallSkill = (await resInstallSkill.json()) as any;
      expect(dataInstallSkill.success).toBe(true);

      // Verify skill was installed on disk
      const skillPath = path.join(tempDir, '.agents', 'skills', 'godot4-syntax-guardian', 'SKILL.md');
      const skillFileExists = await fs.access(skillPath).then(() => true).catch(() => false);
      expect(skillFileExists).toBe(true);

      // Test POST /api/mcps/add
      const resAddMcp = await fetch(`${gui.url}/api/mcps/add`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectDir: tempDir, serverId: 'vgskillframe' })
      });
      const dataAddMcp = (await resAddMcp.json()) as any;
      expect(dataAddMcp.success).toBe(true);

      // Verify .mcp.json exists on disk
      const mcpPath = path.join(tempDir, '.mcp.json');
      const mcpExists = await fs.access(mcpPath).then(() => true).catch(() => false);
      expect(mcpExists).toBe(true);
    } finally {
      await gui.close();
    }
  });

  it('detects Godot projects through symlinks and direct folder paths', async () => {
    // Test direct scan on the project directory
    const directScan = await scanForGodotProjects(tempDir, { maxDepth: 1, includeGodotConfig: false });
    expect(directScan.length).toBe(1);
    expect(directScan[0].name).toBe('Test Godot Game');

    // Create a symlink to tempDir
    const symlinkDir = path.join(os.tmpdir(), `symlink-godot-${Date.now()}`);
    try {
      await fs.symlink(tempDir, symlinkDir, 'dir');
      const symlinkScan = await scanForGodotProjects(symlinkDir, { maxDepth: 1, includeGodotConfig: false });
      expect(symlinkScan.length).toBe(1);
      expect(symlinkScan[0].name).toBe('Test Godot Game');
    } finally {
      try {
        await fs.unlink(symlinkDir);
      } catch {
        // Ignore
      }
    }
  });

  it('compares SemVer versions accurately for CLI self-updates', async () => {
    expect(compareSemver('0.4.0', '0.3.0')).toBe(1);
    expect(compareSemver('0.2.0', '0.4.0')).toBe(-1);
    expect(compareSemver('0.4.0', '0.4.0')).toBe(0);
    expect(compareSemver('v1.0.0', '0.9.9')).toBe(1);

    const ver = await getCurrentCliVersion();
    expect(ver).toBe('0.10.0');
  });

  it('automatically installs and enables the VGskillframe Godot Editor plugin on project selection', async () => {
    const beforeStatus = await getGodotPluginStatus(tempDir);
    expect(beforeStatus.installed).toBe(false);
    expect(beforeStatus.enabled).toBe(false);

    const res = await installGodotPlugin(tempDir);
    expect(res.success).toBe(true);
    expect(res.enabledInProject).toBe(true);

    const afterStatus = await getGodotPluginStatus(tempDir);
    expect(afterStatus.installed).toBe(true);
    expect(afterStatus.enabled).toBe(true);

    const proj = await inspectProject(tempDir);
    expect(proj.hasVGskillframePlugin).toBe(true);
    expect(proj.installedAddons).toContain('vgskillframe');

    const projectGodotContent = await fs.readFile(path.join(tempDir, 'project.godot'), 'utf8');
    expect(projectGodotContent).toContain('[editor_plugins]');
    expect(projectGodotContent).toContain('enabled=PackedStringArray("res://addons/vgskillframe/plugin.cfg")');

    // Verify catalog.json was created for offline Godot Editor usage
    const catalogRaw = await fs.readFile(path.join(tempDir, '.devdock', 'catalog.json'), 'utf8');
    const catalog = JSON.parse(catalogRaw);
    expect(catalog.skills.length).toBeGreaterThan(0);
    expect(catalog.mcpServers.length).toBeGreaterThan(0);
  });

  it('preserves existing Godot editor plugins when enabling and disabling VGskillframe', async () => {
    const projectGodotPath = path.join(tempDir, 'project.godot');
    await fs.writeFile(
      projectGodotPath,
      'config_version=5\n\n[application]\nconfig/name="Test Godot Game"\n\n[editor_plugins]\n\nenabled=PackedStringArray("res://addons/gut/plugin.cfg")\n'
    );

    await enablePluginInProjectGodot(projectGodotPath);
    const updatedRaw = await fs.readFile(projectGodotPath, 'utf8');
    expect(updatedRaw).toContain(
      'enabled=PackedStringArray("res://addons/gut/plugin.cfg", "res://addons/vgskillframe/plugin.cfg")'
    );

    await uninstallGodotPlugin(tempDir);
    const afterUninstallRaw = await fs.readFile(projectGodotPath, 'utf8');
    expect(afterUninstallRaw).toContain('enabled=PackedStringArray("res://addons/gut/plugin.cfg")');
    expect(afterUninstallRaw).not.toContain('res://addons/vgskillframe/plugin.cfg');
  });
});
