import { Command } from 'commander';
import pc from 'picocolors';
import ora from 'ora';
import path from 'node:path';
import fs from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { scanForGodotProjects, inspectProject } from './core/scanner.js';
import { CURATED_SKILLS, installSkill, checkSkillUpdates } from './core/skillsManager.js';
import { OFFICIAL_GODOT_MCP_SERVERS, installMcpServer, listConfiguredMcpServers, pruneDeadMcpServers } from './core/mcpManager.js';
import { serveStdio } from './mcp/server.js';
import { installGodotPlugin, uninstallGodotPlugin, getGodotPluginStatus } from './core/pluginManager.js';
import { updateProject, updateAllProjects } from './core/updater.js';
import { runSystemDiagnostics } from './core/doctor.js';
import { ensureGodotProject, InitRefusedError } from './core/projectGuard.js';
import {
  runFlightRecording,
  loadLastFlight,
  generateAiDebugPrompt,
  clearTelemetry
} from './core/blackbox.js';
import { startGuiServer } from './ui/server.js';
import { startInteractiveTui } from './tui/interactiveTui.js';
import { checkCliVersion, performCliSelfUpdate, performCliUninstall } from './core/selfUpdater.js';
import { checkForUpdates, nextWithJitter } from './core/updateChecker.js';
import { notify } from './core/notifier.js';
import { shouldBackgroundCheck, scheduleBackgroundCheck, printCachedBanner } from './core/background.js';
import { applyUpdates } from './core/applier.js';
import { enableScheduler, disableScheduler } from './core/scheduler.js';
import { readConfig } from './core/config.js';

function readCliPackageVersion(): string {
  try {
    const raw = readFileSync(new URL('../package.json', import.meta.url), 'utf8');
    const parsed = JSON.parse(raw) as { version?: string };
    return parsed.version || '0.6.0';
  } catch {
    return '0.6.0';
  }
}

export function createCli(): Command {
  const program = new Command();
  const cliVersion = readCliPackageVersion();

  program
    .name('vgskillframe')
    .description('VGSkillFrame CLI — Automated AI Skills, MCP Servers and Addon Manager for Godot Projects')
    .version(cliVersion)
    .action(async () => {
      if (process.stdout.isTTY) {
        await startInteractiveTui();
      } else {
        program.help();
      }
    });

  if (shouldBackgroundCheck()) {
    scheduleBackgroundCheck();
  }

  program.hook('postAction', async (_thisCommand, actionCommand) => {
    const cmdName = actionCommand?.name?.() || '';
    // 'serve' speaks JSON-RPC on stdout: printing anything there would corrupt the MCP protocol.
    if (!process.argv.includes('--json') && cmdName !== 'check' && cmdName !== 'update' && cmdName !== 'serve') {
      await printCachedBanner();
    }
  });

  // Command: gui (alias: dashboard)
  program
    .command('gui')
    .alias('dashboard')
    .description('Launch the interactive VGSkillFrame GUI web dashboard in your browser')
    .option('-p, --port <port>', 'Port to run the dashboard server on', '4567')
    .option('-d, --dir <dir>', 'Directory to inspect or manage', '.')
    .option('--no-open', 'Do not open the browser automatically')
    .action(async (options) => {
      const port = parseInt(options.port, 10) || 4567;
      const targetDir = path.resolve(options.dir || '.');
      const spinner = ora('Starting VGSkillFrame GUI Dashboard...').start();
      try {
        const { url, port: actualPort } = await startGuiServer({
          port,
          dir: targetDir,
          openBrowser: options.open !== false
        });
        spinner.succeed(pc.green('VGSkillFrame GUI Dashboard is live!'));
        console.log(pc.bold(pc.cyan(`\n  🚀 Local:   ${pc.underline(url)}`)));
        console.log(pc.gray(`  📁 Target:  ${targetDir}`));
        console.log(pc.gray(`  🔌 Port:    ${actualPort}`));
        console.log(pc.yellow(`\nPress Ctrl+C to stop the GUI server.\n`));
      } catch (err: any) {
        spinner.fail(pc.red(`Failed to start GUI server: ${err.message}`));
      }
    });

  // Command: ui (GUI by default, or TUI with --tui)
  program
    .command('ui')
    .description('Launch interactive User Interface (Web GUI by default, or TUI with --tui)')
    .option('--tui', 'Launch terminal text UI instead of web GUI')
    .option('-p, --port <port>', 'Port to run the dashboard server on', '4567')
    .option('-d, --dir <dir>', 'Directory to inspect or manage', '.')
    .option('--no-open', 'Do not open the browser automatically')
    .action(async (options) => {
      if (options.tui) {
        await startInteractiveTui();
      } else {
        const port = parseInt(options.port, 10) || 4567;
        const targetDir = path.resolve(options.dir || '.');
        const spinner = ora('Starting VGSkillFrame GUI Dashboard...').start();
        try {
          const { url, port: actualPort } = await startGuiServer({
            port,
            dir: targetDir,
            openBrowser: options.open !== false
          });
          spinner.succeed(pc.green('VGSkillFrame GUI Dashboard is live!'));
          console.log(pc.bold(pc.cyan(`\n  🚀 Local:   ${pc.underline(url)}`)));
          console.log(pc.gray(`  📁 Target:  ${targetDir}`));
          console.log(pc.gray(`  🔌 Port:    ${actualPort}`));
          console.log(pc.yellow(`\nPress Ctrl+C to stop the GUI server.\n`));
        } catch (err: any) {
          spinner.fail(pc.red(`Failed to start GUI server: ${err.message}`));
        }
      }
    });

  // Command: tui
  program
    .command('tui')
    .description('Launch minimalist interactive Terminal User Interface (TUI)')
    .action(async () => {
      await startInteractiveTui();
    });

  // Command: upgrade / self-update
  program
    .command('upgrade')
    .alias('self-update')
    .description('Check for the latest VGSkillFrame CLI version and upgrade globally')
    .option('-c, --check', 'Only check if a newer version is available without installing')
    .action(async (options) => {
      const spinner = ora('Checking VGSkillFrame CLI version against NPM & GitHub...').start();
      const check = await checkCliVersion();
      spinner.stop();

      console.log(pc.bold(pc.cyan('\nVGSkillFrame Version Check:')));
      console.log(`  Installed version: ${pc.white('v' + check.currentVersion)}`);
      console.log(
        `  Latest version:    ${
          check.updateAvailable ? pc.yellow('v' + check.latestVersion + ' (Update available!)') : pc.green('v' + check.latestVersion + ' (Up to date)')
        }`
      );

      if (options.check || !check.updateAvailable) {
        if (check.updateAvailable) {
          console.log(pc.yellow(`\nRun ${pc.bold('vgskillframe upgrade')} to install v${check.latestVersion}.\n`));
        } else {
          await performCliSelfUpdate({ force: false });
          console.log(pc.green(`\n✓ Ya tienes la última versión instalada (v${check.currentVersion}).\n`));
        }
        return;
      }

      const updateSpinner = ora(`Actualizando VGSkillFrame CLI (v${check.currentVersion} → v${check.latestVersion})...`).start();
      const res = await performCliSelfUpdate({ force: true });
      if (res.success) {
        updateSpinner.succeed(pc.green(res.message));
        console.log(pc.gray('  ✓ Global binary verified in PATH.\n'));
      } else {
        updateSpinner.fail(pc.red(res.message));
      }
    });

  // Command: uninstall / remove
  program
    .command('uninstall')
    .alias('remove')
    .description('Uninstall VGSkillFrame CLI globally from your system')
    .option('-p, --project', 'Also remove .devdock/ configuration from the current project')
    .action(async (options) => {
      const spinner = ora('Desinstalando VGSkillFrame CLI globalmente...').start();
      const res = await performCliUninstall({ cleanProject: Boolean(options.project) });
      if (res.success) {
        spinner.succeed(pc.green(res.message));
      } else {
        spinner.fail(pc.red(res.message));
      }
    });

  // Command: init
  program
    .command('init')
    .description('Initialize VGskillframe in the current Godot project')
    .option('--create-project', 'Create a new empty project.godot here if the folder is not a Godot project yet')
    .action(async (opts: { createProject?: boolean }) => {
      const spinner = ora('Initializing VGskillframe in project...').start();
      try {
        const cwd = process.cwd();
        const { created: createdProjectGodot } = await ensureGodotProject(cwd, { createProject: opts.createProject });

        // Setup directories
        await fs.mkdir(path.join(cwd, '.devdock'), { recursive: true });
        await fs.mkdir(path.join(cwd, '.agents', 'skills'), { recursive: true });
        await fs.mkdir(path.join(cwd, '.claude', 'skills'), { recursive: true });

        // Install & enable Godot 4 Editor plugin in addons/vgskillframe & project.godot
        await installGodotPlugin(cwd);

        // Install default godot4-syntax-guardian skill
        await installSkill(cwd, 'godot4-syntax-guardian');

        // Configure the VGSkillFrame MCP server (and drop unpublished servers older versions added)
        const pruned = await pruneDeadMcpServers(cwd);
        await installMcpServer(cwd, 'vgskillframe');

        spinner.succeed(pc.green('VGskillframe initialized successfully!'));
        if (createdProjectGodot) {
          console.log(pc.cyan('  ✓ Created default project.godot (Godot 4)'));
        }
        console.log(pc.cyan('  ✓ Godot Editor Plugin installed & enabled (addons/vgskillframe/plugin.cfg)'));
        console.log(pc.cyan('  ✓ .devdock/ directory & catalog created'));
        console.log(pc.cyan('  ✓ Default AI Skill installed (.agents/skills/godot4-syntax-guardian)'));
        console.log(pc.cyan('  ✓ VGSkillFrame MCP server configured in .mcp.json'));
        if (pruned.length) console.log(pc.yellow(`  ✓ Removed unpublished MCP servers from .mcp.json: ${pruned.join(', ')}`));
        console.log(pc.gray('\nOpen your project in Godot: the VGSkillFrame tab is next to 2D, 3D, Script and AssetLib.\n'));
      } catch (err: any) {
        spinner.fail(pc.red(err instanceof InitRefusedError ? err.message : 'Failed to initialize: ' + err.message));
        process.exitCode = 1;
      }
    });

  // Command: scan
  program
    .command('scan [dir]')
    .description('Scan directory for Godot projects and show installed skills, addons and MCPs')
    .action(async (dir = '.') => {
      const targetDir = path.resolve(dir);
      const spinner = ora(`Scanning for Godot projects in ${targetDir} and Godot Engine registry...`).start();

      const projects = await scanForGodotProjects(targetDir, { maxDepth: 6, includeGodotConfig: true });
      spinner.stop();

      if (projects.length === 0) {
        console.log(pc.yellow(`No Godot projects found in ${targetDir} or Godot Engine registry.`));
        console.log(pc.gray('Tip: Run "vgskillframe init" in a project directory to initialize VGskillframe.'));
        return;
      }

      console.log(pc.bold(pc.cyan(`\nFound ${projects.length} Godot project(s):\n`)));

      for (const p of projects) {
        const sourceBadge = p.source === 'godot-registry' ? pc.yellow(' [Godot Engine]') : pc.green(' [Local]');
        console.log(pc.bold(pc.white(`📁 ${p.name}`)) + sourceBadge + pc.gray(` (${p.projectPath})`));
        const plugActive = p.hasVGskillframePlugin || p.hasOrbitKitPlugin;
        console.log(
          `   VGskillframe Plugin: ${
            plugActive ? pc.green('Active (res://addons/vgskillframe/plugin.cfg)') : pc.yellow('not installed')
          }`
        );
        console.log(
          `   Addons: ${p.installedAddons.length ? pc.green(p.installedAddons.join(', ')) : pc.gray('none')}`
        );
        console.log(
          `   AI Skills: ${p.installedSkills.length ? pc.magenta(p.installedSkills.join(', ')) : pc.gray('none')}`
        );
        console.log(
          `   MCP Server Config: ${p.hasMcpConfig ? pc.green('Active (.mcp.json)') : pc.gray('none')}`
        );
        console.log('');
      }
    });

  // Command: update
  program
    .command('update [target]')
    .description('Check & update VGSkillFrame CLI, AI Skills, MCPs, and Addons to the latest versions')
    .option('-a, --all', 'Update all detected Godot projects in the directory tree')
    .option('-c, --cli', 'Only check and update the global VGSkillFrame CLI binary')
    .action(async (target = '.', options) => {
      // 1. Always check if the CLI itself has a newer release
      const verCheck = await checkCliVersion();
      if (verCheck.updateAvailable || options.cli) {
        const cliSpin = ora(
          verCheck.updateAvailable
            ? `New VGSkillFrame CLI found (v${verCheck.currentVersion} → v${verCheck.latestVersion}). Updating CLI...`
            : `Verifying VGSkillFrame CLI v${verCheck.currentVersion}...`
        ).start();
        const selfRes = await performCliSelfUpdate({ force: verCheck.updateAvailable });
        if (selfRes.success) {
          cliSpin.succeed(pc.green(selfRes.message));
        } else {
          cliSpin.warn(pc.yellow(selfRes.message));
        }
        if (options.cli) return;
      } else {
        console.log(pc.gray(`✓ VGSkillFrame CLI v${verCheck.currentVersion} is up to date.`));
      }
      if (options.all) {
        const spinner = ora('Scanning and updating all Godot projects...').start();
        const results = await updateAllProjects(target);
        spinner.stop();

        console.log(pc.bold(pc.cyan(`\nCompleted updates across ${results.length} project(s):\n`)));
        for (const res of results) {
          console.log(pc.bold(pc.white(`Project: ${res.project.name}`)));
          if (res.updatedSkills.length) {
            console.log(pc.green(`  ✓ Skills updated: ${res.updatedSkills.join(', ')}`));
          } else {
            console.log(pc.gray('  - Skills already up to date.'));
          }
          if (res.updatedMcps.length) {
            console.log(pc.green(`  ✓ MCP servers synced: ${res.updatedMcps.join(', ')}`));
          }
          if (res.errors.length) {
            console.log(pc.red(`  ✗ Warnings: ${res.errors.join('; ')}`));
          }
          console.log('');
        }
      } else {
        const spinner = ora('Checking and updating current project...').start();
        const res = await updateProject(target);
        spinner.stop();

        console.log(pc.bold(pc.cyan(`\nUpdate summary for "${res.project.name}":\n`)));
        if (res.updatedSkills.length) {
          console.log(pc.green(`  ✓ Skills updated: ${res.updatedSkills.join(', ')}`));
        } else {
          console.log(pc.gray('  - Skills already up to date.'));
        }
        if (res.updatedMcps.length) {
          console.log(pc.green(`  ✓ MCP servers synced: ${res.updatedMcps.join(', ')}`));
        }
        if (res.errors.length) {
          console.log(pc.red(`  ✗ Errors: ${res.errors.join('; ')}`));
        }
        console.log(pc.green('\nProject is up to date with latest ecosystem standards!\n'));
      }
    });

  // Command group: plugin
  const pluginCmd = program
    .command('plugin')
    .description('Manage the VGskillframe Godot 4 Editor plugin (addons/vgskillframe)');

  pluginCmd
    .command('install [dir]')
    .description('Install and automatically enable the VGskillframe plugin in a Godot project')
    .action(async (dir = '.') => {
      const spinner = ora('Installing VGskillframe Godot Editor plugin...').start();
      const res = await installGodotPlugin(dir);
      if (res.success) {
        spinner.succeed(pc.green(res.message));
      } else {
        spinner.fail(pc.red(res.message));
      }
    });

  pluginCmd
    .command('remove [dir]')
    .alias('uninstall')
    .description('Remove the VGskillframe plugin from a Godot project and disable it in project.godot')
    .action(async (dir = '.') => {
      const spinner = ora('Removing VGskillframe Godot Editor plugin...').start();
      const res = await uninstallGodotPlugin(dir);
      if (res.success) {
        spinner.succeed(pc.green(res.message));
      } else {
        spinner.fail(pc.red(res.message));
      }
    });

  pluginCmd
    .command('status [dir]')
    .description('Check whether the VGskillframe Godot Editor plugin is installed and enabled')
    .action(async (dir = '.') => {
      const status = await getGodotPluginStatus(dir);
      console.log(pc.bold(pc.cyan('\nVGSkillFrame Godot Plugin Status:')));
      console.log(`  Installed in addons/vgskillframe: ${status.installed ? pc.green('Yes (v' + status.version + ')') : pc.yellow('No')}`);
      console.log(`  Enabled in project.godot:        ${status.enabled ? pc.green('Yes') : pc.yellow('No')}\n`);
    });

  // Command group: skill
  const skillCmd = program.command('skill').description('Manage AI coding agent skills');

  skillCmd
    .command('list')
    .description('List all available AI skills in the DevDock catalog')
    .action(() => {
      console.log(pc.bold(pc.cyan('\nAvailable AI Skills for Godot 4:\n')));
      for (const s of CURATED_SKILLS) {
        console.log(pc.bold(pc.magenta(`• ${s.name} (${s.id})`)) + pc.gray(` [v${s.version}]`));
        console.log(`  ${s.description}\n`);
      }
      console.log(pc.gray('Install using: devdock skill install <skill-id>\n'));
    });

  skillCmd
    .command('install <skillId>')
    .description('Install a skill into the current Godot project')
    .action(async (skillId) => {
      const spinner = ora(`Installing skill '${skillId}'...`).start();
      const res = await installSkill(process.cwd(), skillId);
      if (res.success) {
        spinner.succeed(pc.green(res.message));
      } else {
        spinner.fail(pc.red(res.message));
      }
    });

  // Command group: mcp
  program
    .command('port <file>')
    .description('Port a Godot 3 GDScript file to Godot 4 with an AI agent that checks its work with the Godot parser and docs')
    .option('-p, --provider <name>', 'anthropic, openai, gemini, groq, openrouter, mistral, cerebras, together, deepseek, ollama, lmstudio', 'anthropic')
    .option('-m, --model <id>', 'Model id (default for anthropic: claude-opus-5-5)')
    .option('--base-url <url>', 'Any OpenAI-compatible endpoint')
    .option('--key-env <name>', 'Environment variable holding the API key')
    .option('-o, --out <file>', 'Where to write the result (default: <name>.godot4.gd next to the input)')
    .option('--write', 'Replace the input file (the original is kept as <file>.godot3.bak)')
    .option('--max-steps <n>', 'Maximum model turns', '15')
    .action(async (file: string, opts: { provider: string; model?: string; baseUrl?: string; keyEnv?: string; out?: string; write?: boolean; maxSteps: string }) => {
      const fsp = await import('node:fs/promises');
      const { createAgentModel } = await import('./agent/models.js');
      const { portScript, saveTrace } = await import('./agent/port.js');
      const { findProjectRoot } = await import('./mcp/godotProject.js');
      const abs = path.resolve(file);
      let source: string;
      try {
        source = await fsp.readFile(abs, 'utf8');
      } catch {
        console.error(`Cannot read ${file}`);
        process.exitCode = 1;
        return;
      }
      let model;
      try {
        model = createAgentModel({ provider: opts.provider, model: opts.model, baseUrl: opts.baseUrl, keyEnv: opts.keyEnv });
      } catch (e) {
        console.error((e as Error).message);
        process.exitCode = 1;
        return;
      }
      console.log(`Porting ${path.basename(abs)} with ${model.id}…`);
      let res;
      try {
        res = await portScript(model, source, {
        fileName: path.basename(abs),
        maxSteps: Number(opts.maxSteps) || 15,
        onStep: (e) => {
          if (e.kind === 'tool') console.log(`  ${e.ok ? '✓' : '✗'} ${e.name}${e.arg ? ` ${e.arg}` : ''}  (${e.ms} ms)`);
        }
        });
      } catch (e) {
        console.error(`✗ ${(e as Error).message}`);
        process.exitCode = 1;
        return;
      }
      const tokens = `${res.inputTokens.toLocaleString()} in / ${res.outputTokens.toLocaleString()} out tokens`;
      console.log(`\n${res.accepted ? '✓ Accepted' : '✗ Not accepted'} after ${res.steps} turn(s), ${res.toolCalls} tool call(s), ${tokens}, ${(res.ms / 1000).toFixed(1)} s.`);
      if (!res.parserRan) console.log('  Note: Godot was not found (set GODOT_BIN), so only the Godot 3 rules were checked.');
      if (res.notes) console.log(`  Notes: ${res.notes}`);
      for (const d of res.remaining) console.log(`  line ${d.line}: ${d.message}`);
      if (res.code) {
        let dest = opts.out ? path.resolve(opts.out) : abs.replace(/\.gd$/, '') + '.godot4.gd';
        if (opts.write) {
          await fsp.copyFile(abs, `${abs}.godot3.bak`);
          dest = abs;
        }
        await fsp.writeFile(dest, res.code);
        console.log(`  Wrote ${path.relative(process.cwd(), dest) || dest}${opts.write ? ` (original saved as ${path.basename(abs)}.godot3.bak)` : ''}`);
      } else {
        console.log('  The model produced no code.');
      }
      const root = findProjectRoot(path.dirname(abs));
      if (root) console.log(`  Trace: ${path.relative(process.cwd(), await saveTrace(root, abs, res))}`);
      if (!res.accepted) process.exitCode = 2;
    });

  const docsCmd = program.command('docs').description('Search the bundled Godot 4 class reference (same engine as the MCP tools)');

  docsCmd
    .command('search <query...>')
    .description('Search the Godot 4 class reference in words or API names')
    .option('-c, --class <name>', 'Only this class and its parents')
    .option('-n, --limit <n>', 'Number of results', '8')
    .action(async (words: string[], opts: { class?: string; limit: string }) => {
      const { getGodotDocs, formatSearch } = await import('./mcp/godotDocs.js');
      const { embedderFromEnv, DocsVectorStore, hybridSearch } = await import('./mcp/embeddings.js');
      const docs = getGodotDocs();
      const query = words.join(' ');
      const searchOpts = { limit: Number(opts.limit) || 8, className: opts.class };
      const embedder = embedderFromEnv();
      const hits = embedder ? await hybridSearch(docs, new DocsVectorStore(docs, embedder), query, searchOpts) : docs.search(query, searchOpts);
      console.log(formatSearch(docs, query, hits));
    });

  docsCmd
    .command('ref <class> [member]')
    .description('Show a class or one member from the Godot 4 class reference')
    .action(async (cls: string, member?: string) => {
      const { getGodotDocs, formatClassRef } = await import('./mcp/godotDocs.js');
      const r = formatClassRef(getGodotDocs(), cls, member);
      console.log(r.text);
      if (!r.ok) process.exitCode = 1;
    });

  docsCmd
    .command('index')
    .description('Embed every docs entry once (needs VGSF_EMBEDDINGS) for full hybrid search')
    .action(async () => {
      const { getGodotDocs } = await import('./mcp/godotDocs.js');
      const { embedderFromEnv, DocsVectorStore } = await import('./mcp/embeddings.js');
      const embedder = embedderFromEnv();
      if (!embedder) {
        console.error('Set VGSF_EMBEDDINGS first, e.g. VGSF_EMBEDDINGS=ollama (free, local) or VGSF_EMBEDDINGS=openai. See docs/mcp.md.');
        process.exitCode = 1;
        return;
      }
      const docs = getGodotDocs();
      const store = new DocsVectorStore(docs, embedder);
      if (store.complete) {
        console.log(`Already indexed: ${store.size} entries with ${embedder.id}.`);
        return;
      }
      const t0 = Date.now();
      await store.buildFull((done, total) => process.stdout.write(`\r  ${done}/${total} entries`));
      console.log(`\nIndexed ${store.size} entries with ${embedder.id} in ${Math.round((Date.now() - t0) / 1000)} s.`);
    });

  const mcpCmd = program.command('mcp').description('Manage Model Context Protocol (MCP) servers');

  mcpCmd
    .command('list')
    .description('List available Godot MCP servers')
    .action(async () => {
      console.log(pc.bold(pc.cyan('\nAvailable Godot Model Context Protocol (MCP) Servers:\n')));
      for (const s of OFFICIAL_GODOT_MCP_SERVERS) {
        console.log(pc.bold(pc.green(`• ${s.name} (${s.id})`)));
        console.log(`  Command: ${s.command} ${s.args.join(' ')}`);
        console.log(`  ${s.description}\n`);
      }
      console.log(pc.gray('Add to current project using: vgskillframe mcp add <server-id>\n'));
    });

  mcpCmd
    .command('serve')
    .description('Run the VGSkillFrame MCP server over stdio (started by your AI agent via .mcp.json)')
    .option('--project <dir>', 'Godot project folder (default: current folder or the nearest parent with project.godot)')
    .action(async (opts: { project?: string }) => {
      await serveStdio({ cwd: path.resolve(opts.project ?? process.cwd()), version: cliVersion });
    });

  mcpCmd
    .command('stats')
    .description('Show how your AI agent used the VGSkillFrame MCP tools in this project (local log)')
    .option('--project <dir>', 'Godot project folder (default: nearest parent with project.godot)')
    .option('--days <n>', 'Only the last N days')
    .option('--json', 'Print the summary as JSON')
    .action(async (opts: { project?: string; days?: string; json?: boolean }) => {
      const { findProjectRoot } = await import('./mcp/godotProject.js');
      const { readUsage, summarizeUsage, formatUsage, USAGE_FILE } = await import('./mcp/usage.js');
      const root = findProjectRoot(path.resolve(opts.project ?? process.cwd()));
      if (!root) {
        console.error('No project.godot found here or in any parent folder.');
        process.exitCode = 1;
        return;
      }
      const since = opts.days ? Date.now() - Number(opts.days) * 86_400_000 : 0;
      const summary = summarizeUsage(readUsage(root, since));
      if (opts.json) console.log(JSON.stringify(summary, null, 2));
      else console.log(`${formatUsage(summary)}\n\nLog: ${path.join(root, USAGE_FILE)} (local only; disable with VGSF_MCP_LOG=0)`);
    });

  mcpCmd
    .command('add <serverId>')
    .description('Configure an MCP server in the current project (.mcp.json)')
    .action(async (serverId) => {
      const spinner = ora(`Configuring MCP server '${serverId}'...`).start();
      const res = await installMcpServer(process.cwd(), serverId);
      if (res.success) {
        spinner.succeed(pc.green(res.message));
      } else {
        spinner.fail(pc.red(res.message));
      }
    });

  // Command: check
  program
    .command('check [dir]')
    .description('Check remote catalog for CLI updates, new AI skills, and outdated project skills')
    .option('--json', 'Output raw UpdateReport as JSON without colors or spinner')
    .option('-f, --force', 'Ignore cache interval and query catalog immediately')
    .option('-q, --quiet', 'Suppress output if offline')
    .option('-n, --notify', 'Trigger desktop and marker notifications with deduplication')
    .action(async (dir = '.', options) => {
      const targetDir = path.resolve(dir);
      const isJson = Boolean(options.json);
      const spinner = !isJson && !options.quiet ? ora('Consultando catálogo de VGskillframe...').start() : null;

      const report = await checkForUpdates(targetDir, {
        force: Boolean(options.force)
      });

      if (spinner) spinner.stop();

      if (options.notify) {
        const cfg = await readConfig(targetDir);
        await notify(report, {
          terminal: !options.quiet && !isJson,
          desktop: cfg.notify.desktop,
          projectDir: targetDir
        });
      }

      if (isJson) {
        console.log(JSON.stringify(report, null, 2));
        return;
      }

      if (options.quiet) {
        return;
      }

      const catalogLabel = report.catalogGeneratedAt
        ? `catálogo ${report.catalogGeneratedAt}`
        : 'sin catálogo';
      console.log(pc.bold(pc.cyan(`\nVGSkillFrame Check · ${catalogLabel}\n`)));

      if (report.offline) {
        if (report.fromCache && report.catalogGeneratedAt) {
          console.log(
            pc.yellow(`  ⚠ Sin conexión, usando catálogo del ${report.catalogGeneratedAt}\n`)
          );
        } else {
          console.log(pc.yellow('  ⚠ Sin conexión y sin catálogo en caché.\n'));
        }
      }

      if (report.cli) {
        const cliStatus = report.cli.updateAvailable
          ? pc.yellow(`v${report.cli.current} → v${report.cli.latest}   (actualización disponible)`)
          : pc.green(`v${report.cli.current} (al día)`);
        console.log(`  CLI          ${cliStatus}`);

        if (report.cli.belowMin) {
          console.log(
            pc.red(
              `  ⚠ Tu VGskillframe v${report.cli.current} es anterior al mínimo soportado. Actualiza para continuar.`
            )
          );
        }
        if (report.cli.major) {
          console.log(
            pc.yellow(
              `  ⚠ Hay una major nueva (v${report.cli.latest}). No se aplicará automáticamente.`
            )
          );
        }
      }

      console.log(
        `  Skills       ${report.newSkills.length} nuevas, ${report.outdatedSkills.length} desactualizada(s)`
      );
      for (const s of report.newSkills) {
        console.log(pc.green(`    + ${s.id} v${s.version}`));
      }
      for (const s of report.outdatedSkills) {
        console.log(pc.yellow(`    ↑ ${s.id} v${s.from} → v${s.to}`));
      }

      if (report.errors.length > 0 && !report.offline) {
        for (const err of report.errors) {
          console.log(pc.red(`  ✗ ${err}`));
        }
      }

      const hasUpdates =
        Boolean(report.cli?.updateAvailable) ||
        report.newSkills.length > 0 ||
        report.outdatedSkills.length > 0;

      if (hasUpdates) {
        console.log(pc.cyan(`\n  Ejecuta \`vgskillframe update --all\` para aplicar.\n`));
      } else if (!report.offline || report.fromCache) {
        console.log(pc.green('\n  ✓ Todo en órbita. Sin novedades.\n'));
      }
    });

  // Command: watch
  program
    .command('watch [dir]')
    .description('Run a foreground watcher that periodically checks and optionally applies updates')
    .option('-i, --interval <minutes>', 'Check interval in minutes', '60')
    .option('--auto-update', 'Automatically apply safe patch/minor skill updates')
    .option('--notify', 'Send desktop and terminal notifications when updates are detected')
    .option('--once', 'Run a single watch cycle and exit (useful for testing)')
    .action(async (dir = '.', options) => {
      const targetDir = path.resolve(dir);
      const cfg = await readConfig(targetDir);
      const intervalMinutes = Math.max(
        1,
        parseInt(String(options.interval), 10) || cfg.check.intervalMinutes
      );
      const baseIntervalMs = intervalMinutes * 60_000;

      console.log(
        pc.cyan(
          `👁 VGSkillFrame Watch iniciado en ${targetDir} (intervalo base: ${intervalMinutes} min, jitter activo)...`
        )
      );

      let stopped = false;
      const stopHandler = () => {
        stopped = true;
      };
      process.once('SIGINT', stopHandler);
      process.once('SIGTERM', stopHandler);

      while (!stopped) {
        const report = await checkForUpdates(targetDir, { force: true });

        if (options.notify ?? cfg.notify.terminal) {
          await notify(report, {
            terminal: true,
            desktop: Boolean(options.notify ?? cfg.notify.desktop),
            projectDir: targetDir
          });
        }

        if (options.autoUpdate ?? cfg.autoUpdate.skills) {
          const res = await applyUpdates(targetDir, report, {
            autoUpdateSkills: true,
            autoInstallNewSkills: cfg.autoUpdate.newSkills,
            autoUpdateMcps: cfg.autoUpdate.mcps,
            autoUpdateCli: false,
            allowMajor: cfg.autoUpdate.allowMajor
          });
          if (res.applied.length > 0) {
            console.log(pc.green(`  ✓ Actualizaciones aplicadas: ${res.applied.join(', ')}`));
          }
        }

        if (options.once || stopped) break;

        const waitMs = nextWithJitter(baseIntervalMs, 0);
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, waitMs);
          timer.unref?.();
        });
      }
    });

  // Command: autoupdate
  const autoupdateCmd = program
    .command('autoupdate')
    .description('Configure OS-native periodic background update checks (systemd, launchd, schtasks)');

  autoupdateCmd
    .command('enable')
    .description('Enable periodic background update checks in your OS scheduler')
    .option('-e, --every <interval>', 'Check interval (e.g. 6h, 12h, 30m)', '6h')
    .action(async (options) => {
      const res = await enableScheduler({ every: options.every });
      if (res.success) {
        console.log(pc.green(`✓ ${res.message}`));
        for (const art of res.artifacts) {
          console.log(pc.gray(`  Artefacto: ${art}`));
        }
      } else {
        console.log(pc.red(`✗ ${res.message}`));
        process.exitCode = 1;
      }
    });

  autoupdateCmd
    .command('disable')
    .description('Disable and remove OS scheduler units for VGskillframe')
    .action(async () => {
      const res = await disableScheduler();
      if (res.success) {
        console.log(pc.green(`✓ ${res.message}`));
      } else {
        console.log(pc.red(`✗ ${res.message}`));
        process.exitCode = 1;
      }
    });

  // Command: record (aliases: blackbox, crash)
  program
    .command('record [dir]')
    .alias('blackbox')
    .alias('crash')
    .description('Blackbox Flight Recorder — Capture Godot crash telemetry and generate AI-ready debug prompts')
    .option('-l, --last', 'Inspect the last recorded flight and crash diagnostic')
    .option('-p, --prompt', 'Generate an AI-ready Markdown debug prompt for Claude, Cursor, Antigravity')
    .option('-c, --copy', 'Copy the generated AI debug prompt to clipboard')
    .option('--json', 'Output raw flight recording data as JSON')
    .option('--clear', 'Clear stored telemetry and crash logs')
    .option('--godot <path>', 'Custom path to Godot executable')
    .option('-r, --run', 'Launch Godot under Blackbox recording mode')
    .action(async (dir = '.', options) => {
      const targetDir = path.resolve(dir);

      if (options.clear) {
        const { deleted } = await clearTelemetry(targetDir);
        console.log(pc.green(`✓ Cleared ${deleted} telemetry file(s) in ${path.join(targetDir, '.devdock/telemetry')}`));
        return;
      }

      if (options.last || options.prompt || options.copy) {
        const flight = await loadLastFlight(targetDir);
        if (!flight) {
          console.log(pc.yellow(`\n⚠ No flight telemetry records found in ${path.join(targetDir, '.devdock/telemetry')}`));
          console.log(pc.gray(`  Run your game with VGSkillFrame or use "vgskillframe record --run" to start a recording session.\n`));
          return;
        }

        if (options.json) {
          console.log(JSON.stringify(flight, null, 2));
          return;
        }

        const firstIncident = flight.incidents && flight.incidents.length > 0 ? flight.incidents[0] : null;

        if (options.prompt || options.copy) {
          if (!firstIncident) {
            console.log(pc.yellow(`\n⚠ Last flight (${flight.sessionId}) did not report any crash incidents.`));
            console.log(pc.gray(`  Status: ${flight.status}`));
            return;
          }

          const prompt = await generateAiDebugPrompt(firstIncident, {
            projectDir: targetDir,
            copyToClipboard: Boolean(options.copy)
          });

          if (options.prompt) {
            console.log('\n' + prompt + '\n');
          }

          if (options.copy) {
            console.log(pc.green(`\n✓ Copied AI Crash Prompt to clipboard! Paste it into Claude Code, Cursor, or Antigravity.\n`));
          }
          return;
        }

        // Default --last view
        console.log(pc.bold(pc.cyan(`\n✈ VGSkillFrame Blackbox Flight Recorder — Last Incident\n`)));
        console.log(`  Session:      ${pc.bold(flight.sessionId)}`);
        console.log(`  Started:      ${flight.startedAt}`);
        console.log(`  Ended:        ${flight.endedAt || 'active'}`);
        const statusColor = flight.status === 'ok' ? pc.green : pc.red;
        console.log(`  Status:       ${statusColor(flight.status.toUpperCase())} ${flight.exitCode !== undefined ? `(exit code: ${flight.exitCode})` : ''}`);
        console.log(`  Incidents:    ${flight.incidents.length > 0 ? pc.red(flight.incidents.length) : pc.green('0')}`);

        if (flight.incidents.length > 0) {
          console.log(pc.bold(pc.red(`\n  Detected Incidents:`)));
          for (const inc of flight.incidents) {
            console.log(`  • ${pc.bold(inc.errorType)}: ${inc.errorMessage}`);
            if (inc.sourceFile) {
              console.log(pc.gray(`    at ${inc.sourceFile}:${inc.sourceLine || 1}`));
            }
          }
          console.log(pc.cyan(`\n  Tip: Run ${pc.bold('vgskillframe record --prompt --copy')} to copy the AI diagnostic prompt.\n`));
        } else {
          console.log(pc.green(`\n  ✓ No crashes or runtime errors recorded during this session.\n`));
        }
        return;
      }

      // If --json alone
      if (options.json) {
        const flight = await loadLastFlight(targetDir);
        console.log(JSON.stringify(flight || {}, null, 2));
        return;
      }

      // Live recording execution
      console.log(pc.bold(pc.cyan(`\n✈ VGSkillFrame Blackbox Flight Recorder\n`)));
      console.log(pc.gray(`  Target: ${targetDir}`));

      const spinner = ora('Detecting Godot Engine and starting flight recording...').start();
      try {
        spinner.text = 'Running Godot with telemetry capture active... (Press Ctrl+C to stop)';
        const record = await runFlightRecording(targetDir, {
          godotPath: options.godot,
          onLogLine: (line, isError) => {
            if (isError || line.includes('ERROR') || line.includes('CRASH')) {
              spinner.stop();
              process.stderr.write(line);
              spinner.start('Recording live flight telemetry...');
            }
          }
        });

        spinner.succeed(
          record.status === 'ok'
            ? pc.green(`Flight finished cleanly. Telemetry saved to .devdock/telemetry/last_flight.json`)
            : pc.yellow(`Flight terminated with ${record.incidents.length} incident(s). Telemetry saved to .devdock/telemetry/last_flight.json`)
        );

        if (record.incidents.length > 0) {
          console.log(pc.cyan(`\n  Run ${pc.bold('vgskillframe record --prompt --copy')} to generate an AI fix prompt.\n`));
        }
      } catch (err: any) {
        spinner.fail(pc.red(`Flight recording error: ${err.message}`));
      }
    });

  // Command: doctor
  program
    .command('doctor')
    .description('Diagnose Godot, GDScript LSP, and AI assistant environment')
    .action(async () => {
      const spinner = ora('Running VGskillframe diagnostics...').start();
      const items = await runSystemDiagnostics(process.cwd());
      spinner.stop();

      console.log(pc.bold(pc.cyan('\nVGSkillFrame Health Diagnostics:\n')));
      for (const item of items) {
        const icon =
          item.status === 'ok'
            ? pc.green('✓')
            : item.status === 'warning'
            ? pc.yellow('⚠')
            : pc.red('✗');

        console.log(` ${icon} ${pc.bold(item.name)}: ${item.message}`);
      }
      console.log('');
    });

  return program;
}
