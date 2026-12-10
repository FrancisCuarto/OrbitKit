import fs from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CURATED_SKILLS } from './skillsManager.js';
import { OFFICIAL_GODOT_MCP_SERVERS } from './mcpManager.js';

export const VGSKILLFRAME_PLUGIN_ID = 'vgskillframe';
/**
 * The real addon from godot-plugin/addons/vgskillframe, copied into the package at build time
 * (scripts/sync-godot-addon.mjs). Resolves the same from src/core (tests) and dist/core (published).
 */
export const BUNDLED_ADDON_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../assets/godot-addon',
  VGSKILLFRAME_PLUGIN_ID
);

function readBundledAddonVersion(): string {
  try {
    const cfg = readFileSync(path.join(BUNDLED_ADDON_DIR, 'plugin.cfg'), 'utf8');
    return cfg.match(/version="([^"]+)"/)?.[1] ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

export const VGSKILLFRAME_PLUGIN_VERSION = readBundledAddonVersion();
export const VGSKILLFRAME_PLUGIN_CFG_RES = 'res://addons/vgskillframe/plugin.cfg';

export const ORBITKIT_PLUGIN_ID = VGSKILLFRAME_PLUGIN_ID;
export const ORBITKIT_PLUGIN_VERSION = VGSKILLFRAME_PLUGIN_VERSION;
export const ORBITKIT_PLUGIN_CFG_RES = VGSKILLFRAME_PLUGIN_CFG_RES;

export interface PluginInstallResult {
  success: boolean;
  version: string;
  enabledInProject: boolean;
  pluginPath: string;
  message: string;
}

export interface PluginStatus {
  installed: boolean;
  enabled: boolean;
  version: string | null;
}

/**
 * Enables a Godot plugin inside a project.godot file under [editor_plugins]
 */
export async function enablePluginInProjectGodot(
  projectGodotPath: string,
  pluginResPath: string = ORBITKIT_PLUGIN_CFG_RES
): Promise<boolean> {
  const raw = await fs.readFile(projectGodotPath, 'utf8');

  // Check if [editor_plugins] section exists
  const sectionRegex = /^\[editor_plugins\]\s*$/m;
  const sectionMatch = sectionRegex.exec(raw);

  if (!sectionMatch) {
    const suffix = raw.endsWith('\n') ? '' : '\n';
    const updated = `${raw}${suffix}\n[editor_plugins]\n\nenabled=PackedStringArray("${pluginResPath}")\n`;
    await fs.writeFile(projectGodotPath, updated, 'utf8');
    return true;
  }

  // Locate the boundaries of [editor_plugins] section
  const sectionStart = sectionMatch.index + sectionMatch[0].length;
  const restAfterHeader = raw.slice(sectionStart);
  const nextSectionMatch = /^\[[^\]]+\]/m.exec(restAfterHeader);
  const sectionEnd = nextSectionMatch ? sectionStart + nextSectionMatch.index : raw.length;

  const sectionBody = raw.slice(sectionStart, sectionEnd);
  const enabledRegex = /^enabled\s*=\s*PackedStringArray\(([^)]*)\)/m;
  const enabledMatch = enabledRegex.exec(sectionBody);

  if (enabledMatch) {
    const existingItems = enabledMatch[1]
      .split(',')
      .map((s) => s.trim().replace(/^"|"$/g, ''))
      .filter(Boolean);

    if (!existingItems.includes(pluginResPath)) {
      existingItems.push(pluginResPath);
    }

    const formattedArray = existingItems.map((item) => `"${item}"`).join(', ');
    const newEnabledLine = `enabled=PackedStringArray(${formattedArray})`;
    const updatedSectionBody = sectionBody.replace(enabledRegex, newEnabledLine);
    const updated = raw.slice(0, sectionStart) + updatedSectionBody + raw.slice(sectionEnd);
    await fs.writeFile(projectGodotPath, updated, 'utf8');
    return true;
  } else {
    const updatedSectionBody = `\nenabled=PackedStringArray("${pluginResPath}")` + sectionBody;
    const updated = raw.slice(0, sectionStart) + updatedSectionBody + raw.slice(sectionEnd);
    await fs.writeFile(projectGodotPath, updated, 'utf8');
    return true;
  }
}

/**
 * Disables/removes a Godot plugin from project.godot [editor_plugins]
 */
export async function disablePluginInProjectGodot(
  projectGodotPath: string,
  pluginResPath: string = ORBITKIT_PLUGIN_CFG_RES
): Promise<boolean> {
  try {
    const raw = await fs.readFile(projectGodotPath, 'utf8');
    const enabledRegex = /^enabled\s*=\s*PackedStringArray\(([^)]*)\)/m;
    const match = enabledRegex.exec(raw);
    if (!match) return false;

    const existingItems = match[1]
      .split(',')
      .map((s) => s.trim().replace(/^"|"$/g, ''))
      .filter((item) => Boolean(item) && item !== pluginResPath);

    let updated: string;
    if (existingItems.length > 0) {
      const formatted = existingItems.map((i) => `"${i}"`).join(', ');
      updated = raw.replace(enabledRegex, `enabled=PackedStringArray(${formatted})`);
    } else {
      updated = raw.replace(/^enabled\s*=\s*PackedStringArray\([^)]*\)\r?\n?/m, '');
    }

    await fs.writeFile(projectGodotPath, updated, 'utf8');
    return true;
  } catch {
    return false;
  }
}


/**
 * Checks whether the VGskillframe (or legacy OrbitKit) Godot Editor plugin is installed and enabled in a project
 */
export async function getGodotPluginStatus(projectDir: string): Promise<PluginStatus> {
  const vgPluginCfgPath = path.join(projectDir, 'addons', VGSKILLFRAME_PLUGIN_ID, 'plugin.cfg');
  const legacyPluginCfgPath = path.join(projectDir, 'addons', 'orbitkit', 'plugin.cfg');
  const projectGodotPath = path.join(projectDir, 'project.godot');

  let installed = false;
  let version: string | null = null;
  let enabled = false;

  for (const cfgPath of [vgPluginCfgPath, legacyPluginCfgPath]) {
    try {
      const cfgRaw = await fs.readFile(cfgPath, 'utf8');
      installed = true;
      const verMatch = cfgRaw.match(/version="([^"]+)"/);
      if (verMatch) version = verMatch[1];
      break;
    } catch {
      // Continue check
    }
  }

  try {
    const projRaw = await fs.readFile(projectGodotPath, 'utf8');
    enabled =
      projRaw.includes(VGSKILLFRAME_PLUGIN_CFG_RES) ||
      projRaw.includes('res://addons/orbitkit/plugin.cfg');
  } catch {
    enabled = false;
  }

  return { installed, enabled, version };
}

/**
 * Installs the VGskillframe Godot 4 plugin into <projectDir>/addons/vgskillframe,
 * syncs the local catalog in .devdock/catalog.json, and enables the plugin in project.godot.
 */
export async function installGodotPlugin(projectDir: string): Promise<PluginInstallResult> {
  const resolvedDir = path.resolve(projectDir);
  const projectGodotPath = path.join(resolvedDir, 'project.godot');
  const pluginBaseDir = path.join(resolvedDir, 'addons', VGSKILLFRAME_PLUGIN_ID);

  try {
    await fs.access(projectGodotPath);
  } catch {
    return {
      success: false,
      version: VGSKILLFRAME_PLUGIN_VERSION,
      enabledInProject: false,
      pluginPath: pluginBaseDir,
      message: `No project.godot found in ${resolvedDir}`
    };
  }

  try {
    await fs.access(path.join(BUNDLED_ADDON_DIR, 'plugin.cfg'));
  } catch {
    return {
      success: false,
      version: VGSKILLFRAME_PLUGIN_VERSION,
      enabledInProject: false,
      pluginPath: pluginBaseDir,
      message: `Bundled Godot addon not found at ${BUNDLED_ADDON_DIR} (run the package build to sync it).`
    };
  }

  // Replace our addon folder wholesale so files removed in newer versions don't linger.
  await fs.rm(pluginBaseDir, { recursive: true, force: true });
  await fs.cp(BUNDLED_ADDON_DIR, pluginBaseDir, { recursive: true });
  const devdockDir = path.join(resolvedDir, '.devdock');
  await fs.mkdir(devdockDir, { recursive: true });

  // Write curated catalog to .devdock/catalog.json so the Godot Editor plugin works offline
  const catalogData = {
    version: VGSKILLFRAME_PLUGIN_VERSION,
    updatedAt: new Date().toISOString(),
    skills: CURATED_SKILLS,
    mcpServers: OFFICIAL_GODOT_MCP_SERVERS
  };
  await fs.writeFile(
    path.join(devdockDir, 'catalog.json'),
    JSON.stringify(catalogData, null, 2),
    'utf8'
  );

  // Enable automatically in project.godot
  const enabledInProject = await enablePluginInProjectGodot(
    projectGodotPath,
    VGSKILLFRAME_PLUGIN_CFG_RES
  );

  return {
    success: true,
    version: VGSKILLFRAME_PLUGIN_VERSION,
    enabledInProject,
    pluginPath: pluginBaseDir,
    message: `VGskillframe Godot plugin (v${VGSKILLFRAME_PLUGIN_VERSION}) installed in addons/vgskillframe and enabled in project.godot`
  };
}

/**
 * Uninstalls the VGskillframe (and legacy OrbitKit) Godot plugin from a project and disables it in project.godot
 */
export async function uninstallGodotPlugin(
  projectDir: string
): Promise<{ success: boolean; message: string }> {
  const resolvedDir = path.resolve(projectDir);
  const vgPluginBaseDir = path.join(resolvedDir, 'addons', VGSKILLFRAME_PLUGIN_ID);
  const legacyPluginBaseDir = path.join(resolvedDir, 'addons', 'orbitkit');
  const projectGodotPath = path.join(resolvedDir, 'project.godot');

  await disablePluginInProjectGodot(projectGodotPath, VGSKILLFRAME_PLUGIN_CFG_RES);
  await disablePluginInProjectGodot(projectGodotPath, 'res://addons/orbitkit/plugin.cfg');

  try {
    await fs.rm(vgPluginBaseDir, { recursive: true, force: true });
  } catch {
    // Ignore if already removed
  }
  try {
    await fs.rm(legacyPluginBaseDir, { recursive: true, force: true });
  } catch {
    // Ignore if already removed
  }

  return {
    success: true,
    message: `Removed addons/vgskillframe and disabled plugin in project.godot`
  };
}
