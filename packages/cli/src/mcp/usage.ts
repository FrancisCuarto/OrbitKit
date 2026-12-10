import fs from 'node:fs';
import path from 'node:path';

/**
 * Local usage log for the MCP server: one JSON line per tool call in <project>/.devdock/mcp-usage.jsonl.
 * Nothing leaves the machine. Disable with VGSF_MCP_LOG=0.
 */
export interface UsageRecord {
  /** ISO timestamp */
  t: string;
  tool: string;
  ms: number;
  ok: boolean;
  /** Characters returned to the model (a proxy for context cost). */
  chars: number;
  /** MCP client that made the call, e.g. "claude-code 2.1.0". */
  client?: string;
  /** Short, non-secret summary of the arguments (docs query, scene path, ...). */
  arg?: string;
  /** For godot_docs_search: number of results. */
  hits?: number;
  error?: string;
}

export const USAGE_FILE = '.devdock/mcp-usage.jsonl';
const MAX_BYTES = 5 * 1024 * 1024;

export function usageEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return !['0', 'false', 'off'].includes((env.VGSF_MCP_LOG ?? '').toLowerCase());
}

export function appendUsage(projectRoot: string, rec: UsageRecord): void {
  const file = path.join(projectRoot, USAGE_FILE);
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // Keep the log bounded: rotate to .1 once it passes 5 MB.
    try {
      if (fs.statSync(file).size > MAX_BYTES) fs.renameSync(file, `${file}.1`);
    } catch {
      /* first write */
    }
    fs.appendFileSync(file, JSON.stringify(rec) + '\n');
  } catch {
    // Logging must never break a tool call (read-only folders, permissions...).
  }
}

/** Summarises the arguments without storing code bodies or long text. */
export function summarizeArgs(tool: string, args: Record<string, unknown>): string | undefined {
  const s = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').slice(0, 120) : undefined);
  switch (tool) {
    case 'godot_docs_search':
      return s(args.query) && `${s(args.query)}${args.class ? ` [class=${s(args.class)}]` : ''}`;
    case 'godot_class_ref':
      return [s(args.class), s(args.member)].filter(Boolean).join('.');
    case 'godot_scene_tree':
      return s(args.scene);
    case 'gdscript_check':
      return args.path ? s(args.path) : args.code ? `<snippet ${String(args.code).split('\n').length} lines>` : undefined;
    default:
      return undefined;
  }
}

export function readUsage(projectRoot: string, sinceMs = 0): UsageRecord[] {
  const out: UsageRecord[] = [];
  for (const f of [`${USAGE_FILE}.1`, USAGE_FILE]) {
    let raw: string;
    try {
      raw = fs.readFileSync(path.join(projectRoot, f), 'utf8');
    } catch {
      continue;
    }
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue;
      try {
        const r = JSON.parse(line) as UsageRecord;
        if (Date.parse(r.t) >= sinceMs) out.push(r);
      } catch {
        /* skip a torn line */
      }
    }
  }
  return out;
}

export interface ToolStats {
  tool: string;
  calls: number;
  errors: number;
  p50: number;
  p95: number;
  avgChars: number;
}

export interface UsageSummary {
  total: number;
  from?: string;
  to?: string;
  tools: ToolStats[];
  clients: { client: string; calls: number }[];
  topQueries: { query: string; count: number }[];
  /** Docs searches that returned nothing: candidates for the retrieval eval set. */
  zeroHitQueries: string[];
  /** Calls per day, oldest first. */
  perDay: { day: string; calls: number }[];
}

const pct = (sorted: number[], p: number) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] : 0);

export function summarizeUsage(records: UsageRecord[]): UsageSummary {
  const byTool = new Map<string, UsageRecord[]>();
  const clients = new Map<string, number>();
  const queries = new Map<string, number>();
  const zero = new Set<string>();
  const days = new Map<string, number>();
  for (const r of records) {
    (byTool.get(r.tool) ?? byTool.set(r.tool, []).get(r.tool)!).push(r);
    if (r.client) clients.set(r.client, (clients.get(r.client) ?? 0) + 1);
    if (r.tool === 'godot_docs_search' && r.arg) {
      queries.set(r.arg, (queries.get(r.arg) ?? 0) + 1);
      if (r.ok && r.hits === 0) zero.add(r.arg);
    }
    const day = r.t.slice(0, 10);
    days.set(day, (days.get(day) ?? 0) + 1);
  }
  const tools = [...byTool.entries()]
    .map(([tool, rs]) => {
      const ms = rs.map((r) => r.ms).sort((a, b) => a - b);
      return {
        tool,
        calls: rs.length,
        errors: rs.filter((r) => !r.ok).length,
        p50: pct(ms, 50),
        p95: pct(ms, 95),
        avgChars: Math.round(rs.reduce((a, r) => a + r.chars, 0) / rs.length)
      };
    })
    .sort((a, b) => b.calls - a.calls);
  return {
    total: records.length,
    from: records[0]?.t,
    to: records[records.length - 1]?.t,
    tools,
    clients: [...clients.entries()].map(([client, calls]) => ({ client, calls })).sort((a, b) => b.calls - a.calls),
    topQueries: [...queries.entries()].map(([query, count]) => ({ query, count })).sort((a, b) => b.count - a.count).slice(0, 10),
    zeroHitQueries: [...zero].slice(0, 20),
    perDay: [...days.entries()].sort().map(([day, calls]) => ({ day, calls }))
  };
}

export function formatUsage(s: UsageSummary): string {
  if (!s.total) return 'No MCP tool calls recorded yet. Calls are logged when your agent uses the vgskillframe MCP server in this project.';
  const lines = [`MCP usage: ${s.total} tool calls, ${s.from?.slice(0, 10)} → ${s.to?.slice(0, 10)}`, ''];
  const w = Math.max(...s.tools.map((t) => t.tool.length), 4);
  lines.push(`${'Tool'.padEnd(w)}  Calls  Errors   p50 ms   p95 ms  Avg chars`);
  for (const t of s.tools) {
    lines.push(
      `${t.tool.padEnd(w)}  ${String(t.calls).padStart(5)}  ${String(t.errors).padStart(6)}  ${String(t.p50).padStart(7)}  ${String(t.p95).padStart(7)}  ${String(t.avgChars).padStart(9)}`
    );
  }
  if (s.clients.length) lines.push('', `Clients: ${s.clients.map((c) => `${c.client} (${c.calls})`).join(', ')}`);
  if (s.topQueries.length) lines.push('', 'Top docs searches:', ...s.topQueries.map((q) => `  ${String(q.count).padStart(3)}× ${q.query}`));
  if (s.zeroHitQueries.length) lines.push('', 'Docs searches with no results (worth adding to evals/docs-retrieval.json):', ...s.zeroHitQueries.map((q) => `  - ${q}`));
  if (s.perDay.length > 1) {
    const max = Math.max(...s.perDay.map((d) => d.calls));
    lines.push('', 'Calls per day:', ...s.perDay.slice(-14).map((d) => `  ${d.day} ${'█'.repeat(Math.max(1, Math.round((d.calls / max) * 30)))} ${d.calls}`));
  }
  return lines.join('\n');
}
