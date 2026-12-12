import { useState, type ReactNode } from 'react';
import {
  BookOpen,
  Plug,
  Search,
  ShieldCheck,
  LayoutDashboard,
  Bot,
  Radio,
  Activity,
  FlaskConical,
  Terminal,
  Download,
  FolderOpen,
  Gamepad2,
  CircleHelp,
  Check,
  Copy,
  KeyRound,
  Lock,
  Lightbulb,
  Sparkles
} from 'lucide-react';
import { Language } from '../content/translations';
import { safeCopyToClipboard } from '../utils/clipboard';

type Cost = 'free' | 'ai' | 'key';

interface Piece {
  icon: typeof BookOpen;
  name: { es: string; en: string };
  cost: Cost;
  what: { es: string; en: string };
  why: { es: string; en: string };
  cmd?: string;
  how?: { es: string; en: string };
}

const PIECES: Piece[] = [
  {
    icon: BookOpen,
    name: { es: 'Skills', en: 'Skills' },
    cost: 'free',
    what: {
      es: 'Manuales de instrucciones que tu IA lee antes de escribir código. Es como darle a un programador nuevo la guía del estudio: "en Godot 4 se hace así".',
      en: 'Instruction manuals your AI reads before writing code. Like handing a new programmer the studio handbook: "in Godot 4 we do it like this".'
    },
    why: {
      es: 'La IA deja de inventar código viejo de Godot 3. Hay 9: sintaxis de Godot 4, máquinas de estados, multijugador, shaders, guardado, UI, generación procedural y Blender.',
      en: 'The AI stops inventing old Godot 3 code. There are 9: Godot 4 syntax, state machines, multiplayer, shaders, saving, UI, procedural generation and Blender.'
    },
    cmd: 'vgskillframe skill list'
  },
  {
    icon: Plug,
    name: { es: 'Servidor MCP', en: 'MCP server' },
    cost: 'free',
    what: {
      es: 'MCP es un "enchufe" estándar que permite a tu IA usar herramientas. Con este enchufe, tu IA puede mirar tu proyecto (escenas, configuración, errores) en vez de adivinar.',
      en: 'MCP is a standard "plug" that lets your AI use tools. With it, your AI can look at your project (scenes, settings, errors) instead of guessing.'
    },
    why: {
      es: 'Funciona con Claude Code, Cursor, Windsurf, Antigravity y VS Code. No tenés que configurar nada: vgskillframe init lo deja listo.',
      en: 'Works with Claude Code, Cursor, Windsurf, Antigravity and VS Code. Nothing to configure: vgskillframe init sets it up.'
    },
    cmd: 'vgskillframe init'
  },
  {
    icon: Search,
    name: { es: 'Manual de Godot incluido', en: 'Godot manual included' },
    cost: 'free',
    what: {
      es: 'La referencia oficial de Godot 4.7 (la misma de docs.godotengine.org) viene adentro. Tu IA la consulta antes de responder, incluso sin internet.',
      en: 'The official Godot 4.7 reference (the same as docs.godotengine.org) ships inside. Your AI looks things up before answering, even offline.'
    },
    why: {
      es: 'Si la IA busca "KinematicBody2D" (Godot 3), le avisa que ahora se llama CharacterBody2D. Vos también podés buscar desde la terminal (en inglés, como el manual).',
      en: 'If the AI looks for "KinematicBody2D" (Godot 3), it is told the Godot 4 name is CharacterBody2D. You can search from the terminal too.'
    },
    cmd: 'vgskillframe docs search "wait seconds timer"'
  },
  {
    icon: ShieldCheck,
    name: { es: 'Corrector de código', en: 'Code checker' },
    cost: 'free',
    what: {
      es: 'Antes de darte un script, tu IA lo pasa por el corrector real de Godot: el mismo que te marca errores en rojo en el editor.',
      en: 'Before handing you a script, your AI runs it through Godot’s real checker: the same one that underlines errors in red in the editor.'
    },
    why: {
      es: 'Recibís código que abre sin errores, no código que "parece" bien. Necesita Godot 4 instalado en tu PC.',
      en: 'You get code that opens without errors, not code that just looks right. Needs Godot 4 installed on your PC.'
    },
    how: { es: 'Automático cuando tu IA usa el servidor MCP.', en: 'Automatic when your AI uses the MCP server.' }
  },
  {
    icon: LayoutDashboard,
    name: { es: 'Pestaña en Godot', en: 'Godot tab' },
    cost: 'free',
    what: {
      es: 'Un panel dentro del editor, junto a 2D, 3D y Script, que muestra todo en un solo lugar: skills, servidores, la escena, crashes y un chequeo del sistema.',
      en: 'A panel inside the editor, next to 2D, 3D and Script, that shows everything in one place: skills, servers, the scene, crashes and a system check.'
    },
    why: {
      es: 'No hace falta usar la terminal para ver si todo está bien. Instalás y activás cosas con un botón.',
      en: 'No terminal needed to see if everything is fine. Install and toggle things with a button.'
    },
    how: { es: 'Aparece sola después de vgskillframe init. Abrí tu proyecto en Godot.', en: 'Appears after vgskillframe init. Open your project in Godot.' }
  },
  {
    icon: Bot,
    name: { es: 'Agente migrador', en: 'Porting agent' },
    cost: 'key',
    what: {
      es: 'Le das un script viejo de Godot 3 y te devuelve la versión para Godot 4. Escribe un borrador, lo revisa con el corrector, consulta el manual y no termina hasta que Godot acepta el código.',
      en: 'Give it an old Godot 3 script and it returns the Godot 4 version. It drafts, checks with the code checker, looks up the manual, and only stops once Godot accepts the code.'
    },
    why: {
      es: 'Ideal para pasar un proyecto viejo a Godot 4. Tu archivo original no se toca: el resultado queda al lado como archivo.godot4.gd.',
      en: 'Great for moving an old project to Godot 4. Your original file is left alone: the result is saved next to it as file.godot4.gd.'
    },
    cmd: 'vgskillframe port player.gd'
  },
  {
    icon: Radio,
    name: { es: 'Caja negra (Blackbox)', en: 'Blackbox' },
    cost: 'free',
    what: {
      es: 'Como la caja negra de un avión: si tu juego se cuelga, guarda qué error hubo, en qué archivo y línea, y qué teclas tocaste justo antes.',
      en: 'Like a plane’s black box: if your game crashes, it records the error, the file and line, and which keys you pressed right before.'
    },
    why: {
      es: 'Tu IA lee ese informe y sabe exactamente qué arreglar, sin que tengas que copiar y pegar errores.',
      en: 'Your AI reads that report and knows exactly what to fix, with no copy-pasting of errors.'
    },
    cmd: 'vgskillframe record'
  },
  {
    icon: Activity,
    name: { es: 'Estadísticas de uso', en: 'Usage stats' },
    cost: 'free',
    what: {
      es: 'Un registro de qué hizo tu IA: cuántas veces usó cada herramienta, cuánto tardó y si algo falló.',
      en: 'A log of what your AI did: how often it used each tool, how long it took and whether anything failed.'
    },
    why: {
      es: 'Ves si la IA realmente consulta el manual o adivina. Todo queda guardado en tu PC; nada se envía a internet.',
      en: 'See whether the AI really checks the manual or guesses. Everything stays on your PC; nothing is sent online.'
    },
    cmd: 'vgskillframe mcp stats'
  },
  {
    icon: FlaskConical,
    name: { es: 'Evaluaciones', en: 'Evaluations' },
    cost: 'key',
    what: {
      es: 'Pruebas automáticas que miden con números si todo esto ayuda: le piden lo mismo a la IA con y sin VGSkillFrame y comparan los resultados.',
      en: 'Automatic tests that measure with numbers whether all this helps: they ask the AI the same thing with and without VGSkillFrame and compare.'
    },
    why: {
      es: 'No te pedimos que nos creas: los resultados están publicados, incluso cuando la mejora es chica.',
      en: 'We don’t ask you to take our word for it: the results are published, even when the improvement is small.'
    },
    how: { es: 'Opcional, para curiosos. Guía en GitHub (docs/evals.md).', en: 'Optional, for the curious. Guide on GitHub (docs/evals.md).' }
  }
];

const COST_LABEL: Record<Cost, { es: string; en: string; cls: string; icon: typeof Lock }> = {
  free: { es: 'Gratis · no necesita cuenta', en: 'Free · no account needed', cls: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30', icon: Check },
  ai: { es: 'Usa tu IA', en: 'Uses your AI', cls: 'text-sky-300 bg-sky-500/10 border-sky-500/30', icon: Sparkles },
  key: { es: 'Necesita una API key (hay gratis)', en: 'Needs an API key (free ones exist)', cls: 'text-amber-300 bg-amber-500/10 border-amber-500/30', icon: KeyRound }
};

const GLOSSARY: { term: string; termEn?: string; es: string; en: string }[] = [
  {
    term: 'IA / asistente de código',
    termEn: 'AI / coding assistant',
    es: 'Un programa como Claude Code, Cursor o ChatGPT al que le pedís cosas en lenguaje normal ("hacé que el personaje salte") y te escribe el código.',
    en: 'A program like Claude Code, Cursor or ChatGPT that you ask for things in plain words ("make the character jump") and it writes the code.'
  },
  {
    term: 'Agente',
    termEn: 'Agent',
    es: 'Una IA que no solo responde: también usa herramientas por su cuenta (lee archivos, revisa su código, busca en el manual) hasta terminar la tarea.',
    en: 'An AI that doesn’t just answer: it uses tools on its own (reads files, checks its code, searches the manual) until the task is done.'
  },
  {
    term: 'Terminal',
    es: 'La ventana negra donde escribís comandos. En esta página solo tenés que copiar y pegar.',
    en: 'The black window where you type commands. On this page you only copy and paste.'
  },
  {
    term: 'Node.js y npm',
    termEn: 'Node.js and npm',
    es: 'Node.js es un programa gratuito que hace funcionar VGSkillFrame. npm viene con él y sirve para instalarlo con un comando.',
    en: 'Node.js is a free program that runs VGSkillFrame. npm comes with it and installs it with one command.'
  },
  {
    term: 'CLI',
    es: '"Programa de línea de comandos": se usa escribiendo en la terminal. VGSkillFrame es uno (vgskillframe …).',
    en: '"Command-line program": you use it by typing in the terminal. VGSkillFrame is one (vgskillframe …).'
  },
  {
    term: 'MCP',
    es: 'Model Context Protocol. Un estándar para conectar herramientas a una IA, como el USB para conectar cosas a una computadora.',
    en: 'Model Context Protocol. A standard for plugging tools into an AI, like USB for plugging devices into a computer.'
  },
  {
    term: 'API key',
    es: 'Una contraseña que te da un proveedor de IA (Google, Anthropic…) para usar sus modelos desde un programa. Hay gratuitas, como la de Google AI Studio. Nunca la compartas.',
    en: 'A password an AI provider (Google, Anthropic…) gives you to use its models from a program. Free ones exist, like Google AI Studio’s. Never share it.'
  },
  {
    term: 'Token',
    es: 'Un pedacito de texto (más o menos media palabra). Los proveedores de IA cobran y limitan por tokens.',
    en: 'A small piece of text (roughly half a word). AI providers charge and rate-limit by tokens.'
  },
  {
    term: 'Parser / corrector',
    termEn: 'Parser / checker',
    es: 'La parte de Godot que lee tu script y te dice si tiene errores, antes de ejecutar el juego.',
    en: 'The part of Godot that reads your script and tells you if it has errors, before the game runs.'
  },
  {
    term: 'Godot 3 vs Godot 4',
    es: 'Godot 4 cambió muchos nombres (KinematicBody2D → CharacterBody2D, yield → await, export → @export). Las IA aprendieron mucho código viejo y mezclan las dos.',
    en: 'Godot 4 renamed many things (KinematicBody2D → CharacterBody2D, yield → await, export → @export). AIs learned lots of old code and mix both.'
  },
  {
    term: 'Embeddings',
    es: 'Una forma de que la búsqueda entienda el significado y no solo las palabras exactas. Es opcional; sin esto la búsqueda ya funciona bien.',
    en: 'A way for search to understand meaning, not just exact words. Optional; search already works well without it.'
  },
  {
    term: 'Evaluación (eval)',
    termEn: 'Evaluation (eval)',
    es: 'Una prueba repetible que mide si un cambio mejora los resultados de la IA, con números.',
    en: 'A repeatable test that measures, with numbers, whether a change improves the AI’s results.'
  }
];

const FAQ: { q: { es: string; en: string }; a: { es: string; en: string } }[] = [
  {
    q: { es: '¿Cuánto cuesta?', en: 'How much does it cost?' },
    a: {
      es: 'VGSkillFrame es gratis y de código abierto. Lo único que puede costar es la IA que ya uses. El agente migrador necesita una API key, y hay opciones gratuitas (Google Gemini) o locales sin cuenta (Ollama).',
      en: 'VGSkillFrame is free and open source. The only possible cost is the AI you already use. The porting agent needs an API key; free (Google Gemini) or local, account-free (Ollama) options exist.'
    }
  },
  {
    q: { es: '¿Puede romper mi proyecto?', en: 'Can it break my project?' },
    a: {
      es: 'No toca tu código. init solo funciona en una carpeta con project.godot y nunca en tu carpeta personal. Agrega el addon en addons/vgskillframe y un archivo .mcp.json. Para quitarlo: vgskillframe uninstall --project.',
      en: 'It doesn’t touch your code. init only runs in a folder with project.godot and never in your home folder. It adds the addon in addons/vgskillframe and a .mcp.json file. To remove it: vgskillframe uninstall --project.'
    }
  },
  {
    q: { es: '¿Mis archivos o mi API key se envían a algún lado?', en: 'Are my files or API key sent anywhere?' },
    a: {
      es: 'No. El servidor MCP y las estadísticas funcionan en tu PC. Tu API key solo se lee de tu computadora y va directo a tu proveedor de IA cuando usás el agente.',
      en: 'No. The MCP server and stats run on your PC. Your API key is only read from your computer and goes straight to your AI provider when you use the agent.'
    }
  },
  {
    q: { es: '¿Qué IA necesito?', en: 'Which AI do I need?' },
    a: {
      es: 'Cualquiera que soporte MCP: Claude Code, Cursor, Windsurf, Antigravity o VS Code. Si todavía no usás ninguna, Claude Code o Cursor son buenos para empezar.',
      en: 'Any with MCP support: Claude Code, Cursor, Windsurf, Antigravity or VS Code. If you don’t use one yet, Claude Code or Cursor are good starting points.'
    }
  },
  {
    q: { es: 'Mi proyecto es de Godot 3, ¿sirve?', en: 'My project is Godot 3, does it work?' },
    a: {
      es: 'VGSkillFrame está pensado para Godot 4.3 o más nuevo. Si estás migrando, el agente vgskillframe port te ayuda a pasar cada script a Godot 4.',
      en: 'VGSkillFrame targets Godot 4.3 or newer. If you are migrating, the vgskillframe port agent helps move each script to Godot 4.'
    }
  },
  {
    q: { es: '¿Tengo que saber usar la terminal?', en: 'Do I need to know the terminal?' },
    a: {
      es: 'No. Son tres comandos para copiar y pegar, y después todo se ve en la pestaña de Godot.',
      en: 'No. It’s three commands to copy and paste, then everything shows up in the Godot tab.'
    }
  }
];

function Cmd({ cmd }: { cmd: string }) {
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
      <span className="break-all">
        <span className="text-godot-400 select-none">$ </span>
        {cmd}
      </span>
      {copied ? <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> : <Copy className="w-3.5 h-3.5 text-slate-500 shrink-0" />}
    </button>
  );
}

function Step({ n, icon: Icon, title, children }: { n: number; icon: typeof BookOpen; title: string; children: ReactNode }) {
  return (
    <li className="rounded-xl bg-godot-card border border-godot-border p-5 space-y-3 min-w-0">
      <div className="flex items-center gap-3">
        <span className="w-8 h-8 rounded-full bg-godot-500/20 border border-godot-500/40 text-godot-200 font-black flex items-center justify-center shrink-0">{n}</span>
        <Icon className="w-4 h-4 text-godot-300 shrink-0" />
        <h4 className="text-white font-bold leading-tight">{title}</h4>
      </div>
      <div className="text-sm text-slate-300 leading-relaxed space-y-3">{children}</div>
    </li>
  );
}

export function BeginnerGuide({ lang }: { lang: Language }) {
  const es = lang === 'es';
  const L = (o: { es: string; en: string }) => (es ? o.es : o.en);

  return (
    <section id="guide" className="relative z-10 py-20 px-4 max-w-7xl mx-auto border-t border-godot-border/60">
      {/* Intro */}
      <div className="max-w-3xl mx-auto mb-12 text-center space-y-3">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-godot-500/10 border border-godot-500/30 text-xs font-mono text-godot-200">
          <Lightbulb className="w-3.5 h-3.5" />
          {es ? 'Empezá acá · Guía fácil' : 'Start here · Easy guide'}
        </span>
        <h2 className="text-3xl sm:text-5xl font-black text-white tracking-[-0.03em] [text-wrap:balance]">
          {es ? '¿Qué es VGSkillFrame? Explicado en simple.' : 'What is VGSkillFrame? Explained simply.'}
        </h2>
        <p className="text-slate-300 text-sm sm:text-base leading-relaxed [text-wrap:pretty]">
          {es
            ? 'Si usás una IA para programar tu juego en Godot, seguro te pasó: te da código que no funciona. VGSkillFrame le enseña a tu IA a programar bien en Godot 4 y le da herramientas para revisar su propio trabajo. No hace falta saber nada de IA para usarlo.'
            : 'If you use an AI to code your Godot game, you have probably seen it: it gives you code that doesn’t work. VGSkillFrame teaches your AI to write proper Godot 4 and gives it tools to check its own work. No AI knowledge needed.'}
        </p>
      </div>

      {/* The problem in one example */}
      <div className="rounded-xl bg-godot-card border border-godot-border p-6 sm:p-8 mb-6">
        <h3 className="text-xl font-extrabold text-white tracking-tight mb-1">{es ? 'El problema, en un ejemplo' : 'The problem, in one example'}</h3>
        <p className="text-sm text-slate-400 mb-5 [text-wrap:pretty]">
          {es
            ? 'Le pedís a una IA "hacé que el enemigo espere 1 segundo". Muchas veces responde con código de Godot 3, que Godot 4 rechaza.'
            : 'You ask an AI to "make the enemy wait 1 second". It often answers with Godot 3 code, which Godot 4 rejects.'}
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <figure className="rounded-lg border border-red-500/30 bg-red-500/[0.04] p-4 min-w-0">
            <figcaption className="text-xs font-semibold text-red-300 mb-2">{es ? '✗ IA sola: código de Godot 3' : '✗ AI alone: Godot 3 code'}</figcaption>
            <pre className="text-xs font-mono text-slate-200 overflow-x-auto leading-relaxed">
              <code>{`extends KinematicBody2D        # ${es ? 'ya no existe' : 'no longer exists'}
export var speed = 200          # ${es ? 'ahora es @export' : 'now @export'}

func esperar():
    yield(get_tree().create_timer(1), "timeout")`}</code>
            </pre>
            <p className="text-xs text-red-200/80 mt-2">{es ? 'Godot 4 marca 3 errores y el juego no arranca.' : 'Godot 4 reports 3 errors and the game won’t start.'}</p>
          </figure>
          <figure className="rounded-lg border border-emerald-500/30 bg-emerald-500/[0.04] p-4 min-w-0">
            <figcaption className="text-xs font-semibold text-emerald-300 mb-2">{es ? '✓ IA con VGSkillFrame: Godot 4' : '✓ AI with VGSkillFrame: Godot 4'}</figcaption>
            <pre className="text-xs font-mono text-slate-200 overflow-x-auto leading-relaxed">
              <code>{`extends CharacterBody2D
@export var speed = 200

func esperar():
    await get_tree().create_timer(1).timeout`}</code>
            </pre>
            <p className="text-xs text-emerald-200/80 mt-2">
              {es ? 'La IA leyó la skill de Godot 4 y revisó el código con el corrector de Godot antes de dártelo.' : 'The AI read the Godot 4 skill and checked the code with Godot’s checker before giving it to you.'}
            </p>
          </figure>
        </div>
      </div>

      {/* Pieces */}
      <h3 className="text-2xl font-extrabold text-white tracking-tight mt-14 mb-2">{es ? 'Qué trae, pieza por pieza' : 'What’s inside, piece by piece'}</h3>
      <p className="text-sm text-slate-400 mb-6 [text-wrap:pretty]">
        {es
          ? 'Cada pieza explicada como si nunca hubieras oído hablar de ella. No necesitás usarlas todas: con instalar y correr vgskillframe init ya funcionan las principales.'
          : 'Each piece explained as if you had never heard of it. You don’t need all of them: installing and running vgskillframe init turns on the main ones.'}
      </p>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {PIECES.map((p) => {
          const c = COST_LABEL[p.cost];
          const CostIcon = c.icon;
          return (
            <article key={p.name.en} className="rounded-xl bg-godot-card border border-godot-border p-5 flex flex-col gap-3 min-w-0">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-lg bg-godot-500/15 border border-godot-500/30 flex items-center justify-center shrink-0">
                  <p.icon className="w-5 h-5 text-godot-200" />
                </span>
                <h4 className="text-white font-bold text-lg leading-tight">{L(p.name)}</h4>
              </div>
              <span className={`self-start inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold ${c.cls}`}>
                <CostIcon className="w-3 h-3" />
                {L(c)}
              </span>
              <p className="text-sm text-slate-200 leading-relaxed [text-wrap:pretty]">
                <span className="text-slate-400 font-semibold">{es ? 'Qué es: ' : 'What it is: '}</span>
                {L(p.what)}
              </p>
              <p className="text-sm text-slate-300 leading-relaxed [text-wrap:pretty]">
                <span className="text-slate-400 font-semibold">{es ? 'Para qué te sirve: ' : 'Why it helps: '}</span>
                {L(p.why)}
              </p>
              <div className="mt-auto pt-1">{p.cmd ? <Cmd cmd={p.cmd} /> : <p className="text-xs text-slate-500">{p.how && L(p.how)}</p>}</div>
            </article>
          );
        })}
      </div>

      {/* Getting started */}
      <h3 className="text-2xl font-extrabold text-white tracking-tight mt-14 mb-2">{es ? 'Empezá en 4 pasos' : 'Get started in 4 steps'}</h3>
      <p className="text-sm text-slate-400 mb-6">
        {es ? 'Unos 5 minutos. Copiá y pegá cada comando en la terminal.' : 'About 5 minutes. Copy and paste each command into the terminal.'}
      </p>
      <ol className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <Step n={1} icon={Download} title={es ? 'Instalá Node.js' : 'Install Node.js'}>
          <p>
            {es ? 'Descargá la versión "LTS" desde ' : 'Download the "LTS" version from '}
            <a href="https://nodejs.org" target="_blank" rel="noreferrer" className="text-godot-300 hover:text-white underline underline-offset-2">
              nodejs.org
            </a>
            {es ? ' e instalala como cualquier programa. Es gratis.' : ' and install it like any program. It’s free.'}
          </p>
        </Step>
        <Step n={2} icon={Terminal} title={es ? 'Instalá VGSkillFrame' : 'Install VGSkillFrame'}>
          <p>{es ? 'Abrí una terminal y pegá:' : 'Open a terminal and paste:'}</p>
          <Cmd cmd="npm install -g @francisiv/vgskillframe" />
          <p className="text-xs text-slate-400">
            {es
              ? '¿Cómo abro una terminal? Windows: tecla Windows y escribí "PowerShell". Mac: Cmd + Espacio y "Terminal". Linux: Ctrl + Alt + T.'
              : 'How do I open a terminal? Windows: Windows key, type "PowerShell". Mac: Cmd + Space, "Terminal". Linux: Ctrl + Alt + T.'}
          </p>
        </Step>
        <Step n={3} icon={FolderOpen} title={es ? 'Activalo en tu juego' : 'Turn it on in your game'}>
          <p>{es ? 'Entrá a la carpeta de tu juego (la que tiene project.godot) y activalo:' : 'Go to your game folder (the one with project.godot) and turn it on:'}</p>
          <Cmd cmd={es ? 'cd ruta/a/mi-juego' : 'cd path/to/my-game'} />
          <Cmd cmd="vgskillframe init" />
        </Step>
        <Step n={4} icon={Gamepad2} title={es ? 'Abrí Godot y tu IA' : 'Open Godot and your AI'}>
          <p>
            {es
              ? 'En Godot vas a ver la pestaña VGSkillFrame arriba. Abrí tu IA (Claude Code, Cursor…) en la misma carpeta y pedile cosas como siempre: ahora programa en Godot 4 y revisa su código.'
              : 'In Godot you’ll see the VGSkillFrame tab at the top. Open your AI (Claude Code, Cursor…) in the same folder and ask as usual: it now writes Godot 4 and checks its code.'}
          </p>
        </Step>
      </ol>

      {/* Glossary + FAQ */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-14">
        <div className="rounded-xl bg-godot-card border border-godot-border p-6 sm:p-8 min-w-0">
          <h3 className="text-xl font-extrabold text-white tracking-tight mb-1">{es ? 'Palabras raras, en simple' : 'Jargon, in plain words'}</h3>
          <p className="text-sm text-slate-400 mb-5">{es ? 'Las vas a ver en esta página y en la documentación.' : 'You’ll see these on this page and in the docs.'}</p>
          <dl className="space-y-3.5">
            {GLOSSARY.map((g) => (
              <div key={g.term}>
                <dt className="text-sm font-bold text-godot-200">{es ? g.term : g.termEn ?? g.term}</dt>
                <dd className="text-sm text-slate-300 leading-relaxed [text-wrap:pretty]">{es ? g.es : g.en}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="rounded-xl bg-godot-card border border-godot-border p-6 sm:p-8 min-w-0">
          <h3 className="text-xl font-extrabold text-white tracking-tight mb-1 flex items-center gap-2">
            <CircleHelp className="w-5 h-5 text-godot-300" />
            {es ? 'Preguntas frecuentes' : 'Frequently asked questions'}
          </h3>
          <p className="text-sm text-slate-400 mb-5">{es ? 'Tocá una pregunta para ver la respuesta.' : 'Tap a question to see the answer.'}</p>
          <div className="space-y-2">
            {FAQ.map((f, i) => (
              <details key={f.q.en} className="group rounded-lg border border-godot-border bg-godot-950/60 open:border-godot-500/40" open={i === 0}>
                <summary className="cursor-pointer list-none px-4 py-3 text-sm font-semibold text-white flex items-center justify-between gap-3">
                  {L(f.q)}
                  <span className="text-godot-300 transition group-open:rotate-45 text-lg leading-none">+</span>
                </summary>
                <p className="px-4 pb-4 text-sm text-slate-300 leading-relaxed [text-wrap:pretty]">{L(f.a)}</p>
              </details>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
