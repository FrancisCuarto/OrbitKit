import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

/** Thrown when `init` must not touch a directory; the message is shown to the user as-is. */
export class InitRefusedError extends Error {}

export interface EnsureProjectOptions {
  /** Explicit opt-in to create a new project.godot when the directory has none. */
  createProject?: boolean;
  /** Overridable for tests. */
  homeDir?: string;
}

/**
 * Makes sure `dir` is a Godot project before `init` writes into it.
 *
 * A project.godot in a folder makes Godot *run* that folder as a game when launched from it,
 * so creating one by accident (e.g. in $HOME) breaks opening the editor from the desktop launcher.
 * We therefore never create one implicitly, and never in the home directory or a filesystem root.
 */
export async function ensureGodotProject(dir: string, opts: EnsureProjectOptions = {}): Promise<{ created: boolean }> {
  const target = path.resolve(dir);
  const godotFile = path.join(target, 'project.godot');
  try {
    await fs.access(godotFile);
    return { created: false };
  } catch {
    // no project yet: decide below
  }

  const home = path.resolve(opts.homeDir ?? os.homedir());
  if (target === home || target === path.parse(target).root) {
    throw new InitRefusedError(
      `Refusing to initialize in ${target}: it is your ${target === home ? 'home directory' : 'filesystem root'}, not a Godot project. ` +
        'Open a terminal inside your Godot project folder (the one containing project.godot) and run it there.'
    );
  }
  if (!opts.createProject) {
    throw new InitRefusedError(
      `No project.godot found in ${target}. Run this inside a Godot project, ` +
        'or pass --create-project to create a new empty Godot 4 project in this folder.'
    );
  }

  const projectName = path.basename(target).replace(/"/g, '');
  const baseConfig = `; Engine configuration file.\n; Initialized by VGskillframe\nconfig_version=5\n\n[application]\n\nconfig/name="${projectName}"\nconfig/features=PackedStringArray("4.3", "Forward Plus")\n`;
  await fs.writeFile(godotFile, baseConfig, 'utf8');
  return { created: true };
}
