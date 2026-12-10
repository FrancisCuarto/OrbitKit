#!/usr/bin/env node
// Builds packages/cli/data/godot-docs.json.gz from the official Godot class reference.
//
//   git clone --depth 1 --branch 4.7.2-stable --filter=blob:none --sparse https://github.com/godotengine/godot.git /tmp/godot
//   (cd /tmp/godot && git sparse-checkout set --no-cone 'doc/classes/*.xml' 'modules/*/doc_classes/*.xml')
//   node scripts/build-godot-docs.mjs /tmp/godot 4.7.2-stable
//
// The class reference is part of the Godot Engine repository (MIT license,
// Copyright (c) 2014-present Godot Engine contributors).
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const [srcDir, version = 'unknown'] = process.argv.slice(2);
if (!srcDir) {
  console.error('usage: build-godot-docs.mjs <godot-source-dir> [version]');
  process.exit(1);
}

const xmlFiles = [];
const classesDir = join(srcDir, 'doc', 'classes');
for (const f of readdirSync(classesDir)) if (f.endsWith('.xml')) xmlFiles.push(join(classesDir, f));
const modulesDir = join(srcDir, 'modules');
if (existsSync(modulesDir)) {
  for (const m of readdirSync(modulesDir)) {
    const d = join(modulesDir, m, 'doc_classes');
    if (!existsSync(d)) continue;
    for (const f of readdirSync(d)) if (f.endsWith('.xml')) xmlFiles.push(join(d, f));
  }
}

const decode = (s) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, '&');

const attrs = (tag) => {
  const out = {};
  for (const m of tag.matchAll(/([\w:]+)="([^"]*)"/g)) out[m[1]] = decode(m[2]);
  return out;
};

/** Godot BBCode → compact plain text that keeps code readable. */
export function cleanBBCode(raw) {
  let s = decode(raw);
  // Keep only the GDScript variant of multi-language code samples.
  s = s.replace(/\[codeblocks\]([\s\S]*?)\[\/codeblocks\]/g, (_, inner) => {
    const gd = inner.match(/\[gdscript[^\]]*\]([\s\S]*?)\[\/gdscript\]/);
    return gd ? `\n\`\`\`gdscript\n${dedent(gd[1])}\n\`\`\`\n` : '';
  });
  s = s.replace(/\[codeblock[^\]]*\]([\s\S]*?)\[\/codeblock\]/g, (_, c) => `\n\`\`\`gdscript\n${dedent(c)}\n\`\`\`\n`);
  s = s.replace(/\[csharp[^\]]*\][\s\S]*?\[\/csharp\]/g, '');
  // Inline markup is rewritten outside code blocks only, so `arr[i]` in samples survives.
  return s
    .split(/(```[\s\S]*?```)/)
    .map((part) => (part.startsWith('```') ? part : cleanInline(part)))
    .join('')
    .trim();
}

function cleanInline(t) {
  return t
    .replace(/\[code[^\]]*\]([\s\S]*?)\[\/code\]/g, '`$1`')
    .replace(/\[url=[^\]]*\]([\s\S]*?)\[\/url\]/g, '$1')
    .replace(/\[(method|constructor|operator) ([^\]]+)\]/g, '`$2()`')
    .replace(/\[(member|signal|constant|enum|param|annotation|theme_item) ([^\]]+)\]/g, '`$2`')
    .replace(/\[br\]/g, '\n')
    .replace(/\[\/?(b|i|u|kbd|center)\]/g, '')
    .replace(/\[color=[^\]]*\]|\[\/color\]|\[font=[^\]]*\]|\[\/font\]/g, '')
    .replace(/\[([A-Za-z@][A-Za-z0-9_]*)\]/g, '$1') // [Node2D], [int] → Node2D, int
    .replace(/\[lb\]/g, '[')
    .replace(/\[rb\]/g, ']')
    .replace(/^[\t ]+/gm, '')
    .replace(/\n{3,}/g, '\n\n');
}

function dedent(code) {
  const lines = code.replace(/^\n+|\s+$/g, '').split('\n');
  const indents = lines.filter((l) => l.trim()).map((l) => l.match(/^\t*/)[0].length);
  const min = indents.length ? Math.min(...indents) : 0;
  return lines.map((l) => l.slice(min).replace(/\t/g, '    ')).join('\n');
}

const section = (xml, name) => {
  const m = xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`));
  return m ? m[1] : '';
};

const fmtParams = (body) =>
  [...body.matchAll(/<param ([^>]*)\/>/g)]
    .map(([, a]) => {
      const p = attrs(a);
      return `${p.name}: ${p.type}${p.default !== undefined ? ` = ${p.default}` : ''}`;
    })
    .join(', ');

const entries = [];
const classes = [];

for (const file of xmlFiles.sort()) {
  const xml = readFileSync(file, 'utf8');
  const head = xml.match(/<class ([^>]*)>/);
  if (!head) continue;
  const ca = attrs(head[1]);
  const cls = ca.name;
  const brief = cleanBBCode(section(xml, 'brief_description'));
  const description = cleanBBCode(section(xml, 'description').split('<tutorials>')[0]);
  classes.push({ name: cls, inherits: ca.inherits || '', brief, description, deprecated: ca.deprecated ? cleanBBCode(ca.deprecated) : undefined });
  entries.push({ c: cls, k: 'class', n: cls, s: ca.inherits ? `class ${cls} extends ${ca.inherits}` : `class ${cls}`, d: brief || description.slice(0, 400) });

  const memberLists = [
    ['method', 'methods', /<method ([^>]*)>([\s\S]*?)<\/method>/g],
    ['constructor', 'constructors', /<constructor ([^>]*)>([\s\S]*?)<\/constructor>/g],
    ['operator', 'operators', /<operator ([^>]*)>([\s\S]*?)<\/operator>/g],
    ['signal', 'signals', /<signal ([^>]*)>([\s\S]*?)<\/signal>/g],
    ['annotation', 'annotations', /<annotation ([^>]*)>([\s\S]*?)<\/annotation>/g]
  ];
  for (const [kind, sec, re] of memberLists) {
    for (const [, a, body] of section(xml, sec).matchAll(re)) {
      const m = attrs(a);
      const ret = body.match(/<return type="([^"]*)"/);
      const params = fmtParams(body);
      const quals = m.qualifiers ? ` ${m.qualifiers}` : '';
      const s =
        kind === 'signal'
          ? `signal ${m.name}(${params})`
          : kind === 'annotation'
            ? `${m.name}(${params})`
            : `${m.name}(${params}) -> ${ret ? ret[1] : 'void'}${quals}`;
      entries.push({ c: cls, k: kind, n: m.name, s, d: cleanBBCode(section(body, 'description')), x: m.deprecated ? 1 : undefined });
    }
  }
  for (const [, a, body] of section(xml, 'members').matchAll(/<member ([^>]*)>([\s\S]*?)<\/member>/g)) {
    const m = attrs(a);
    const type = m.enum ? `${m.type} (${m.enum})` : m.type;
    entries.push({ c: cls, k: 'property', n: m.name, s: `${m.name}: ${type}${m.default !== undefined ? ` = ${m.default}` : ''}`, d: cleanBBCode(body), x: m.deprecated ? 1 : undefined });
  }
  for (const [, a, body] of section(xml, 'constants').matchAll(/<constant ([^>]*)>([\s\S]*?)<\/constant>/g)) {
    const m = attrs(a);
    entries.push({ c: cls, k: 'constant', n: m.name, s: `${m.enum ? `${m.enum}.` : ''}${m.name} = ${m.value}`, d: cleanBBCode(body) });
  }
  for (const [, a, body] of section(xml, 'theme_items').matchAll(/<theme_item ([^>]*)>([\s\S]*?)<\/theme_item>/g)) {
    const m = attrs(a);
    entries.push({ c: cls, k: 'theme_item', n: m.name, s: `theme ${m.data_type} ${m.name}: ${m.type}${m.default !== undefined ? ` = ${m.default}` : ''}`, d: cleanBBCode(body) });
  }
}

for (const e of entries) if (e.x === undefined) delete e.x;

const out = { version, source: 'https://github.com/godotengine/godot (doc/classes, modules/*/doc_classes)', license: 'MIT, Copyright (c) 2014-present Godot Engine contributors', classes, entries };
const here = dirname(fileURLToPath(import.meta.url));
const dest = join(here, '..', 'data', 'godot-docs.json.gz');
mkdirSync(dirname(dest), { recursive: true });
const gz = gzipSync(JSON.stringify(out), { level: 9 });
writeFileSync(dest, gz);
console.log(`${classes.length} classes, ${entries.length} entries → ${dest} (${(gz.length / 1024).toFixed(0)} KiB)`);
