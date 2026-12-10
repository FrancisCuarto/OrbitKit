import fs from 'node:fs/promises';
import path from 'node:path';

export interface McpServerDefinition {
  id: string;
  name: string;
  description: string;
  command: string;
  args: string[];
  env?: Record<string, string>;
}

export const OFFICIAL_GODOT_MCP_SERVERS: McpServerDefinition[] = [
  {
    id: 'vgskillframe',
    name: 'VGSkillFrame Godot MCP',
    description:
      'Godot 4 project tools for your agent: project info, .tscn scene trees, GDScript checks (Godot 3 mistakes + real Godot parser), live editor state and Blackbox crashes.',
    command: 'npx',
    args: ['-y', '@francisiv/vgskillframe@latest', 'mcp', 'serve']
  },
  {
    id: 'ctx7',
    name: 'Context7 (ctx7) Live Documentation MCP',
    description: 'Fetches real-time, version-specific documentation and code examples straight from Upstash Context7 to avoid AI hallucinations.',
    command: 'npx',
    args: ['-y', 'ctx7', 'mcp']
  }
];

/**
 * Server ids that older versions wrote into .mcp.json, pointing at @devdock/mcp-* packages that were
 * never published to npm. Agents fail to start them, so we replace them with the real server.
 */
export const DEAD_MCP_SERVER_IDS = ['godot-engine-bridge', 'godot-lsp', 'godot-docs', 'godot-scene-inspector', 'godot-gut-runner'];

export interface McpConfigFile {
  mcpServers: Record<string, {
    command: string;
    args: string[];
    env?: Record<string, string>;
  }>;
}

/**
 * Adds or updates an MCP server in a project-level or global config file
 */
export async function installMcpServer(
  targetDir: string,
  serverId: string
): Promise<{ success: boolean; message: string }> {
  const server = OFFICIAL_GODOT_MCP_SERVERS.find((s) => s.id === serverId);
  if (!server && DEAD_MCP_SERVER_IDS.includes(serverId)) {
    return {
      success: false,
      message: `'${serverId}' was never published and has been removed. Use 'vgskillframe' instead: it covers scene inspection, GDScript checks and live editor state.`
    };
  }
  if (!server) {
    return {
      success: false,
      message: `Unknown MCP server '${serverId}'. Available: ${OFFICIAL_GODOT_MCP_SERVERS.map((s) => s.id).join(', ')}`
    };
  }

  const configPath = path.join(targetDir, '.mcp.json');
  let config: McpConfigFile = { mcpServers: {} };

  try {
    const raw = await fs.readFile(configPath, 'utf8');
    config = JSON.parse(raw);
    if (!config.mcpServers) config.mcpServers = {};
  } catch {
    // New file
  }

  pruneDeadServers(config);
  config.mcpServers[server.id] = {
    command: server.command,
    args: server.args,
    env: server.env
  };

  await fs.mkdir(targetDir, { recursive: true });
  await fs.writeFile(configPath, JSON.stringify(config, null, 2), 'utf8');

  return {
    success: true,
    message: `Configured '${server.name}' in ${configPath}`
  };
}

/**
 * Lists configured MCP servers in a directory
 */
export async function listConfiguredMcpServers(targetDir: string): Promise<string[]> {
  const configPath = path.join(targetDir, '.mcp.json');
  try {
    const raw = await fs.readFile(configPath, 'utf8');
    const config: McpConfigFile = JSON.parse(raw);
    return Object.keys(config.mcpServers || {});
  } catch {
    return [];
  }
}

/** Removes only entries we created that point at unpublished @devdock/mcp-* packages. */
function pruneDeadServers(config: McpConfigFile): string[] {
  const removed: string[] = [];
  for (const id of DEAD_MCP_SERVER_IDS) {
    const entry = config.mcpServers[id];
    if (entry && (entry.args ?? []).some((a) => a.startsWith('@devdock/mcp-'))) {
      delete config.mcpServers[id];
      removed.push(id);
    }
  }
  return removed;
}

/** Cleans unpublished servers out of an existing .mcp.json. Returns the removed ids. */
export async function pruneDeadMcpServers(targetDir: string): Promise<string[]> {
  const configPath = path.join(targetDir, '.mcp.json');
  let config: McpConfigFile;
  try {
    config = JSON.parse(await fs.readFile(configPath, 'utf8'));
  } catch {
    return [];
  }
  if (!config.mcpServers) return [];
  const removed = pruneDeadServers(config);
  if (removed.length) await fs.writeFile(configPath, JSON.stringify(config, null, 2), 'utf8');
  return removed;
}
