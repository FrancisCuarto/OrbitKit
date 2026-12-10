import { useState } from 'react';
import { LayoutDashboard, FlaskConical, ShieldCheck, Plug, Bot, Activity, Check, Copy } from 'lucide-react';
import { Language } from '../content/translations';
import { safeCopyToClipboard } from '../utils/clipboard';

const SHOTS = {
  overview: { src: '/godot-tab-overview.webp', es: 'Resumen', en: 'Overview' },
  blackbox: { src: '/godot-tab-blackbox.webp', es: 'Blackbox', en: 'Blackbox' }
} as const;
type ShotId = keyof typeof SHOTS;

const PAGES = [
  { name: 'Overview', es: 'Salud del proyecto de un vistazo', en: 'Project health at a glance' },
  { name: 'AI Skills', es: 'Buscar, instalar y reinstalar skills', en: 'Search, install and reinstall skills' },
  { name: 'MCP Servers', es: 'Activar servidores en .mcp.json', en: 'Toggle servers in .mcp.json' },
  { name: 'Scene', es: 'Jerarquía en vivo para tus agentes', en: 'Live hierarchy for your agents' },
  { name: 'Blackbox', es: 'Crashes con archivo:línea y eventos previos', en: 'Crashes with file:line and prior events' },
  { name: 'Doctor', es: 'Diagnóstico del entorno', en: 'Environment checks' }
];

const MCP_TOOLS = [
  { name: 'godot_docs_search', es: 'Busca en la referencia oficial de Godot 4.7, sin conexión', en: 'Searches the official Godot 4.7 reference, offline' },
  { name: 'godot_class_ref', es: 'Firma y descripción exactas de una clase o método', en: 'Exact signature and description of a class or method' },
  { name: 'godot_project_info', es: 'Escena principal, autoloads, plugins y acciones de input', en: 'Main scene, autoloads, plugins and input actions' },
  { name: 'godot_scene_tree', es: 'Un .tscn como árbol de nodos legible', en: 'A .tscn as a readable node tree' },
  { name: 'gdscript_check', es: 'Errores de Godot 3 en Godot 4 + el parser real de Godot', en: 'Godot 3 habits in Godot 4 + the real Godot parser' },
  { name: 'godot_editor_state', es: 'La escena abierta ahora mismo en el editor', en: 'The scene open in the editor right now' },
  { name: 'godot_last_crash', es: 'Último crash del Blackbox con archivo:línea', en: 'Last Blackbox crash with file:line' }
];

const PROVIDERS = ['Anthropic', 'Gemini', 'Groq', 'Cerebras', 'Mistral', 'OpenRouter', 'Ollama', 'LM Studio', 'OpenAI'];

function CopyLine({ cmd }: { cmd: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void safeCopyToClipboard(cmd);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
      className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-godot-950 border border-godot-border font-mono text-xs text-slate-200 hover:border-godot-500/60 transition text-left"
    >
      <span className="truncate">
        <span className="text-godot-400 select-none">$ </span>
        {cmd}
      </span>
      {copied ? <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> : <Copy className="w-3.5 h-3.5 text-slate-500 shrink-0" />}
    </button>
  );
}

export function ReleaseHighlights({ lang }: { lang: Language }) {
  const [shot, setShot] = useState<ShotId>('overview');
  const es = lang === 'es';

  return (
    <section id="whats-new" className="relative z-10 py-20 px-4 max-w-7xl mx-auto border-t border-godot-border/60">
      <div className="max-w-3xl mx-auto mb-12 text-center space-y-3">
        <span className="inline-flex items-center px-2.5 py-1 rounded bg-emerald-500/10 border border-emerald-500/30 text-xs font-mono text-emerald-300">
          {es ? 'Nuevo en v0.8 – v0.11' : 'New in v0.8 – v0.11'}
        </span>
        <h2 className="text-3xl sm:text-5xl font-black text-white tracking-[-0.03em] [text-wrap:balance]">
          {es ? 'Todo VGSkillFrame, dentro de Godot' : 'All of VGSkillFrame, inside Godot'}
        </h2>
        <p className="text-slate-300 text-sm sm:text-base leading-relaxed [text-wrap:pretty]">
          {es
            ? 'Una pestaña propia en el editor, evaluaciones que miden si las skills ayudan de verdad, y un init que nunca toca carpetas que no son proyectos.'
            : 'A dedicated editor tab, evaluations that measure whether skills really help, and an init that never touches folders that are not projects.'}
        </p>
        <p className="text-xs text-slate-400">
          {es ? '¿Términos raros? ' : 'Unfamiliar terms? '}
          <a href="#guide" className="text-godot-300 underline underline-offset-2 hover:text-white">
            {es ? 'Mirá la guía fácil y el glosario' : 'See the easy guide and glossary'}
          </a>
        </p>
      </div>

      {/* Editor tab */}
      <div className="rounded-xl bg-godot-card border border-godot-border p-6 sm:p-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-4 space-y-4">
            <div className="inline-flex items-center space-x-2 text-godot-300 text-xs font-mono">
              <LayoutDashboard className="w-4 h-4" />
              <span>{es ? 'Pestaña principal del editor' : 'Editor main-screen tab'}</span>
            </div>
            <h3 className="text-2xl font-extrabold text-white tracking-tight [text-wrap:balance]">
              {es ? 'Junto a 2D, 3D, Script y AssetLib' : 'Right next to 2D, 3D, Script and AssetLib'}
            </h3>
            <p className="text-sm text-slate-300 leading-relaxed [text-wrap:pretty]">
              {es
                ? 'Al ejecutar vgskillframe init en tu proyecto, aparece la pestaña VGSkillFrame con todo el estado de tus herramientas de IA.'
                : 'Run vgskillframe init in your project and the VGSkillFrame tab appears with the full state of your AI tooling.'}
            </p>
            <ul className="space-y-2 text-sm">
              {PAGES.map((p) => (
                <li key={p.name} className="flex gap-2">
                  <Check className="w-4 h-4 mt-0.5 text-emerald-400 shrink-0" />
                  <span>
                    <span className="text-white font-semibold">{p.name}</span>
                    <span className="text-slate-400"> — {es ? p.es : p.en}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <figure className="lg:col-span-8 space-y-3 min-w-0">
            <div role="tablist" aria-label={es ? 'Capturas' : 'Screenshots'} className="flex gap-2">
              {(Object.keys(SHOTS) as ShotId[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={shot === id}
                  onClick={() => setShot(id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold border transition ${
                    shot === id
                      ? 'bg-godot-500/15 border-godot-500/50 text-white'
                      : 'bg-godot-950 border-godot-border text-slate-400 hover:text-white'
                  }`}
                >
                  {es ? SHOTS[id].es : SHOTS[id].en}
                </button>
              ))}
            </div>
            <a href={SHOTS[shot].src} target="_blank" rel="noreferrer" className="block" aria-label={es ? 'Abrir captura a tamaño completo' : 'Open full-size screenshot'}>
            <img
              src={SHOTS[shot].src}
              width={1346}
              height={540}
              loading="lazy"
              decoding="async"
              alt={
                es
                  ? `Pestaña VGSkillFrame en el editor de Godot 4.8, página ${SHOTS[shot].es}`
                  : `VGSkillFrame tab in the Godot 4.8 editor, ${SHOTS[shot].en} page`
              }
              className="w-full h-auto rounded-lg border border-godot-border bg-godot-950 hover:border-godot-500/60 transition"
            />
            </a>
            <figcaption className="text-xs text-slate-500">
              {es ? 'Captura real del editor (Godot 4.8, proyecto de prueba).' : 'Real editor screenshot (Godot 4.8, test project).'}
            </figcaption>
          </figure>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
        {/* Evals */}
        <div className="rounded-xl bg-godot-card border border-godot-border p-6 sm:p-8 space-y-4 min-w-0">
          <div className="inline-flex items-center space-x-2 text-purple-300 text-xs font-mono">
            <FlaskConical className="w-4 h-4" />
            <span>packages/evals</span>
          </div>
          <h3 className="text-xl font-extrabold text-white tracking-tight [text-wrap:balance]">
            {es ? '¿Las skills mejoran al modelo? Ahora se mide.' : 'Do skills improve the model? Now it is measured.'}
          </h3>
          <p className="text-sm text-slate-300 leading-relaxed [text-wrap:pretty]">
            {es
              ? 'Cada tarea de Godot 4 se ejecuta sin skill y con skill. Las respuestas se corrigen solas con reglas de sintaxis y compilando el código en Godot real. El informe muestra la diferencia de acierto y el coste en tokens.'
              : 'Each Godot 4 task runs without and with the skill. Answers are graded automatically with syntax rules and by parsing the code in real Godot. The report shows the pass-rate delta and the token cost.'}
          </p>
          <CopyLine cmd="pnpm --filter @devdock/evals eval -- --provider groq --model <id> --rpm 10" />
          <div className="flex flex-wrap gap-1.5">
            {PROVIDERS.map((p) => (
              <span key={p} className="px-2 py-0.5 rounded bg-godot-950 border border-godot-border text-[11px] font-mono text-slate-300">
                {p}
              </span>
            ))}
          </div>
          <p className="text-xs text-slate-500">
            {es
              ? 'Funciona con capas gratuitas y modelos locales. Tu API key se lee solo de variables de entorno.'
              : 'Works with free tiers and local models. Your API key is read from environment variables only.'}{' '}
            <a
              href="https://github.com/FrancisCuarto/OrbitKit/blob/main/docs/evals.md"
              target="_blank"
              rel="noreferrer"
              className="text-godot-300 hover:text-white underline underline-offset-2"
            >
              {es ? 'Guía de evaluaciones' : 'Evaluation guide'}
            </a>
          </p>
        </div>

        {/* Safe init */}
        <div className="rounded-xl bg-godot-card border border-godot-border p-6 sm:p-8 space-y-4 min-w-0">
          <div className="inline-flex items-center space-x-2 text-emerald-300 text-xs font-mono">
            <ShieldCheck className="w-4 h-4" />
            <span>vgskillframe init</span>
          </div>
          <h3 className="text-xl font-extrabold text-white tracking-tight [text-wrap:balance]">
            {es ? 'Un init que no se equivoca de carpeta' : 'An init that never picks the wrong folder'}
          </h3>
          <p className="text-sm text-slate-300 leading-relaxed [text-wrap:pretty]">
            {es
              ? 'Si la carpeta no tiene project.godot, init se detiene y explica qué hacer. Nunca convierte tu carpeta personal en un proyecto, algo que antes hacía que Godot no abriera desde el escritorio.'
              : 'If the folder has no project.godot, init stops and explains what to do. It never turns your home folder into a project, which used to stop Godot from opening from the desktop.'}
          </p>
          <CopyLine cmd={es ? 'cd mi-juego && vgskillframe init' : 'cd my-game && vgskillframe init'} />
          <CopyLine cmd="vgskillframe init --create-project" />
          <p className="text-xs text-slate-500">
            {es
              ? '--create-project crea un proyecto vacío de Godot 4 a propósito. Actualiza con: vgskillframe upgrade'
              : '--create-project explicitly creates an empty Godot 4 project. Upgrade with: vgskillframe upgrade'}
          </p>
        </div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
        {/* Port agent (v0.11.0) */}
        <div className="rounded-xl bg-godot-card border border-godot-border p-6 sm:p-8 space-y-4 min-w-0">
          <div className="inline-flex items-center space-x-2 text-amber-300 text-xs font-mono">
            <Bot className="w-4 h-4" />
            <span>vgskillframe port · v0.11.0</span>
          </div>
          <h3 className="text-xl font-extrabold text-white tracking-tight [text-wrap:balance]">
            {es ? 'Un agente que migra Godot 3 a Godot 4 y se corrige solo' : 'An agent that ports Godot 3 to Godot 4 and checks itself'}
          </h3>
          <p className="text-sm text-slate-300 leading-relaxed [text-wrap:pretty]">
            {es
              ? 'Escribe el borrador, lo pasa por el parser real de Godot, consulta la documentación oficial y solo termina cuando el script compila. Con Claude o con cualquier proveedor compatible con OpenAI, incluidos los gratuitos y Ollama.'
              : 'It drafts the script, runs it through the real Godot parser, looks up the official docs, and only finishes once the script parses. With Claude or any OpenAI-compatible provider, including free tiers and Ollama.'}
          </p>
          <CopyLine cmd="vgskillframe port scripts/player.gd" />
          <p className="text-xs text-slate-500">
            {es ? 'Incluye una evaluación: agente vs. un solo prompt sobre 8 scripts reales de Godot 3.' : 'Ships with an eval: agent vs a single prompt on 8 real Godot 3 scripts.'}{' '}
            <a href="https://github.com/FrancisCuarto/OrbitKit/blob/main/docs/agent.md" target="_blank" rel="noreferrer" className="text-godot-300 hover:text-white underline underline-offset-2">
              {es ? 'Guía del agente' : 'Agent guide'}
            </a>
          </p>
        </div>

        {/* Usage stats (v0.11.0) */}
        <div className="rounded-xl bg-godot-card border border-godot-border p-6 sm:p-8 space-y-4 min-w-0">
          <div className="inline-flex items-center space-x-2 text-sky-300 text-xs font-mono">
            <Activity className="w-4 h-4" />
            <span>vgskillframe mcp stats · v0.11.0</span>
          </div>
          <h3 className="text-xl font-extrabold text-white tracking-tight [text-wrap:balance]">
            {es ? 'Mirá cómo usa tu agente las herramientas' : 'See how your agent uses the tools'}
          </h3>
          <p className="text-sm text-slate-300 leading-relaxed [text-wrap:pretty]">
            {es
              ? 'Cada llamada al servidor MCP queda en un registro local: herramienta, latencia, errores y cliente. Lo ves en la terminal o en la pestaña de Godot, y las búsquedas sin resultados alimentan las evaluaciones.'
              : 'Every MCP tool call goes to a local log: tool, latency, errors and client. See it in the terminal or the Godot tab, and feed zero-result searches back into the evals.'}
          </p>
          <CopyLine cmd="vgskillframe mcp stats --days 7" />
          <p className="text-xs text-slate-500">
            {es
              ? 'Nada sale de tu máquina. Búsqueda semántica opcional con embeddings (Ollama, Gemini, OpenAI…).'
              : 'Nothing leaves your machine. Optional semantic search with embeddings (Ollama, Gemini, OpenAI…).'}
          </p>
        </div>
      </div>

      {/* MCP server (v0.10.0) */}
      <div className="rounded-xl bg-godot-card border border-godot-border p-6 sm:p-8 mt-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-4 min-w-0">
            <div className="inline-flex items-center space-x-2 text-sky-300 text-xs font-mono">
              <Plug className="w-4 h-4" />
              <span>vgskillframe mcp serve · v0.10.0</span>
            </div>
            <h3 className="text-xl font-extrabold text-white tracking-tight [text-wrap:balance]">
              {es ? 'Un servidor MCP propio, dentro de la CLI' : 'Its own MCP server, built into the CLI'}
            </h3>
            <p className="text-sm text-slate-300 leading-relaxed [text-wrap:pretty]">
              {es
                ? 'Tu agente (Claude Code, Cursor, Windsurf…) consulta la documentación oficial de Godot 4 en vez de inventar APIs de Godot 3, lee el proyecto y valida GDScript con el parser real antes de proponerte código. Solo lectura y siempre dentro de la carpeta del proyecto. init lo configura en .mcp.json.'
                : 'Your agent (Claude Code, Cursor, Windsurf…) looks up the official Godot 4 docs instead of inventing Godot 3 APIs, reads the project and validates GDScript with the real parser before proposing code. Read-only and always confined to the project folder. init configures it in .mcp.json.'}
            </p>
            <CopyLine cmd="vgskillframe mcp add vgskillframe" />
            <p className="text-xs text-slate-500">
              <a
                href="https://github.com/FrancisCuarto/OrbitKit/blob/main/docs/mcp.md"
                target="_blank"
                rel="noreferrer"
                className="text-godot-300 hover:text-white underline underline-offset-2"
              >
                {es ? 'Documentación del servidor MCP' : 'MCP server documentation'}
              </a>
            </p>
          </div>
          <ul className="lg:col-span-7 space-y-2 text-sm min-w-0">
            {MCP_TOOLS.map((t) => (
              <li key={t.name} className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-3 px-3 py-2 rounded-lg bg-godot-950 border border-godot-border">
                <code className="font-mono text-xs text-sky-300 shrink-0 sm:w-44">{t.name}</code>
                <span className="text-slate-300">{es ? t.es : t.en}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
