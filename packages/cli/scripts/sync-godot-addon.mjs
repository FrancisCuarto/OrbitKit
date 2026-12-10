// Copies the real Godot addon into the CLI package so `vgskillframe init` installs exactly
// what lives in godot-plugin/addons/vgskillframe (single source of truth).
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const pkg = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.resolve(pkg, '../../godot-plugin/addons/vgskillframe');
const dest = path.join(pkg, 'assets/godot-addon/vgskillframe');

await fs.rm(dest, { recursive: true, force: true });
// .import files hold project-local import cache paths; Godot regenerates them.
await fs.cp(src, dest, { recursive: true, filter: (p) => !p.endsWith('.import') });
const files = (await fs.readdir(dest, { recursive: true })).filter((f) => f.includes('.'));
console.log(`synced Godot addon: ${files.length} files -> ${path.relative(pkg, dest)}`);
