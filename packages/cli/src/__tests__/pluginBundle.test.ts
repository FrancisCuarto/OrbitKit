import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { installGodotPlugin, BUNDLED_ADDON_DIR, VGSKILLFRAME_PLUGIN_VERSION } from '../core/pluginManager.js';

const repoAddon = path.resolve(BUNDLED_ADDON_DIR, '../../../../../godot-plugin/addons/vgskillframe');

describe('bundled Godot addon', () => {
  let tmp: string;
  beforeEach(async () => {
    tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'vgsf-addon-'));
    await fs.writeFile(path.join(tmp, 'project.godot'), 'config_version=5\n');
  });
  afterEach(async () => { await fs.rm(tmp, { recursive: true, force: true }); });

  it('installs exactly the addon from godot-plugin/ (main-screen tab version)', async () => {
    const res = await installGodotPlugin(tmp);
    expect(res.success).toBe(true);
    const installed = path.join(tmp, 'addons/vgskillframe');
    for (const rel of ['plugin.gd', 'plugin.cfg', 'ui/vgskillframe_panel.gd', 'services/editor_bridge.gd', 'icon.svg']) {
      expect(await fs.readFile(path.join(installed, rel), 'utf8'), rel).toBe(await fs.readFile(path.join(repoAddon, rel), 'utf8'));
    }
    expect(await fs.readFile(path.join(installed, 'plugin.gd'), 'utf8')).toContain('_has_main_screen');
  });

  it('reports the version declared in the addon plugin.cfg', async () => {
    const cfg = await fs.readFile(path.join(repoAddon, 'plugin.cfg'), 'utf8');
    expect(VGSKILLFRAME_PLUGIN_VERSION).toBe(cfg.match(/version="([^"]+)"/)![1]);
  });

  it('removes files left over from older addon versions on reinstall', async () => {
    const stale = path.join(tmp, 'addons/vgskillframe/ui/orbitkit_panel.gd');
    await fs.mkdir(path.dirname(stale), { recursive: true });
    await fs.writeFile(stale, 'old');
    await installGodotPlugin(tmp);
    await expect(fs.access(stale)).rejects.toThrow();
  });
});
