import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ensureGodotProject, InitRefusedError } from '../core/projectGuard.js';

describe('ensureGodotProject', () => {
  let tmp: string;
  beforeEach(async () => { tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'vgsf-guard-')); });
  afterEach(async () => { await fs.rm(tmp, { recursive: true, force: true }); });

  const exists = (p: string) => fs.access(p).then(() => true, () => false);

  it('accepts an existing Godot project without touching it', async () => {
    await fs.writeFile(path.join(tmp, 'project.godot'), 'config_version=5\n');
    await expect(ensureGodotProject(tmp, { homeDir: '/nonexistent-home' })).resolves.toEqual({ created: false });
    expect(await fs.readFile(path.join(tmp, 'project.godot'), 'utf8')).toBe('config_version=5\n');
  });

  it('refuses a plain folder unless createProject is passed', async () => {
    await expect(ensureGodotProject(tmp, { homeDir: '/nonexistent-home' })).rejects.toThrow(/--create-project/);
    expect(await exists(path.join(tmp, 'project.godot'))).toBe(false);
  });

  it('creates a project only with explicit opt-in', async () => {
    await expect(ensureGodotProject(tmp, { createProject: true, homeDir: '/nonexistent-home' })).resolves.toEqual({ created: true });
    expect(await fs.readFile(path.join(tmp, 'project.godot'), 'utf8')).toContain('config_version=5');
  });

  it('never turns the home directory into a project, even with opt-in', async () => {
    const err = await ensureGodotProject(tmp, { createProject: true, homeDir: tmp }).catch((e) => e);
    expect(err).toBeInstanceOf(InitRefusedError);
    expect(err.message).toMatch(/home directory/);
    expect(await exists(path.join(tmp, 'project.godot'))).toBe(false);
  });

  it('never initializes a filesystem root', async () => {
    const root = path.parse(tmp).root;
    await expect(ensureGodotProject(root, { createProject: true, homeDir: tmp })).rejects.toThrow(/filesystem root/);
  });
});
