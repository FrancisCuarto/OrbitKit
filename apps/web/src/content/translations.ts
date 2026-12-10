export type Language = 'es' | 'en';

export const TRANSLATIONS = {
  es: {
    nav: {
      docs: 'Documentación',
      features: 'Características',
      howItWorks: 'Cómo funciona',
      mcp: 'Servidores MCP',
      skills: 'AI Skills',
      github: 'GitHub',
      install: 'Instalar CLI'
    },
    hero: {
      badge: 'Ecosistema Godot 4.x + Asistentes de IA',
      headline1: 'Tu IA programando en Godot 4,',
      headline2: 'sin código viejo ni errores.',
      sub: 'VGSkillFrame es gratis. Le enseña Godot 4 a tu asistente de IA (Claude Code, Cursor, Antigravity…), le deja ver tu proyecto y revisar su código con el corrector real de Godot. Se instala con un comando y aparece como una pestaña dentro de Godot.',
      btnDocs: 'Ver Documentación',
      btnGithub: 'Ver en GitHub',
      tabInstall: 'Instalar Global',
      tabGui: 'Interfaz GUI',
      tabUpgradeCli: 'Actualizar CLI',
      tabUninstallCli: 'Desinstalar CLI',
      tabScan: 'Escanear Proyectos',
      tabUpdate: 'Actualizar Proyectos',
      tabMcp: 'Conectar MCP',
      tabRecord: 'Blackbox (Crashes)'
    },
    problem: {
      eyebrow: 'El Problema vs La Solución',
      title: 'Programar juegos con IA, antes y después.',
      beforeTitle: 'Sin VGSkillFrame',
      before1: 'Bajás addons y guías a mano, copiando archivos entre proyectos.',
      before2: 'La IA te da código de Godot 3 (yield, KinematicBody2D) que Godot 4 rechaza.',
      before3: 'La IA no ve tus escenas ni tus errores: adivina.',
      before4: 'No sabés qué proyectos tienen herramientas viejas o rotas.',
      afterTitle: 'Con VGSkillFrame',
      after1: 'Un comando lo instala todo, verificado para que ningún archivo dañado entre a tu proyecto.',
      after2: 'Skills (manuales para la IA) que le enseñan cómo se escribe en Godot 4.',
      after3: 'Tu IA ve tus escenas, consulta el manual oficial de Godot y revisa su código con el corrector de Godot.',
      after4: 'Un solo comando ("vgskillframe update --all") actualiza todos tus proyectos a la vez.'
    },
    features: {
      eyebrow: 'Funcionalidades',
      headline: 'Todo lo que necesitas para tu entorno Godot.',
      sub: 'Sin configuraciones complicadas. Si sos nuevo en esto, empezá por la Guía fácil.',
      card1: {
        title: 'Escáner Automático de Proyectos',
        desc: 'Con "vgskillframe scan" encuentra todos tus proyectos de Godot y te dice cuáles tienen herramientas viejas.'
      },
      card2: {
        title: 'Tu IA ve tu proyecto (MCP)',
        desc: 'Tu IA puede mirar tus escenas y configuración, buscar en el manual de Godot 4.7 (sin internet) y revisar su código antes de dártelo.'
      },
      card3: {
        title: 'AI Skills Optimizados para Godot 4',
        desc: '9 manuales que tu IA lee antes de programar: sintaxis de Godot 4, máquinas de estados, multijugador, shaders, guardado, UI y más.'
      },
      card4: {
        title: 'Actualizador Global en Lote',
        desc: 'Con "vgskillframe update --all" actualizás los skills y el addon de todos tus juegos de una vez.'
      },
      card5: {
        title: 'Instalación segura',
        desc: 'Cada archivo se verifica (SHA-256) antes de instalarse. Nunca escribe fuera de la carpeta de tu juego.'
      },
      card6: {
        title: 'Médico del Sistema ("vgskillframe doctor")',
        desc: 'Revisa que todo esté bien instalado (Node.js, Godot y su versión) y te dice qué falta si algo no anda.'
      }
    },
    how: {
      eyebrow: 'Paso a Paso',
      headline: 'Tres pasos y listo.',
      step1Title: '1. Instala el CLI globalmente',
      step1Desc: 'Con Node.js instalado, pegá en la terminal: "npm i -g @francisiv/vgskillframe". Funciona en Windows, macOS y Linux.',
      step2Title: '2. Inicializa o escanea tu espacio',
      step2Desc: 'Dentro de la carpeta de tu juego, corré "vgskillframe init". Agrega la pestaña de Godot y conecta tu IA.',
      step3Title: '3. Tu agente de IA ahora domina Godot',
      step3Desc: 'Pedile cosas a tu IA como siempre. Ahora lee los skills, mira tu proyecto y revisa su código con Godot.'
    },
    docs: {
      eyebrow: 'Guía Completa',
      title: 'Documentación Oficial',
      sub: 'Aprende a instalar, configurar y sacarle el máximo provecho a VGSkillFrame (Videogame Skill Frame).',
      tabCli: 'Comandos CLI',
      tabMcp: 'Configurar MCP',
      tabSkills: 'Catálogo de Skills',
      tabPlugin: 'Plugin de Godot'
    }
  },
  en: {
    nav: {
      docs: 'Documentation',
      features: 'Features',
      howItWorks: 'How it Works',
      mcp: 'MCP Servers',
      skills: 'AI Skills',
      github: 'GitHub',
      install: 'Install CLI'
    },
    hero: {
      badge: 'Godot 4.x + AI Agent Ecosystem',
      headline1: 'Your AI writing Godot 4,',
      headline2: 'without old code or errors.',
      sub: 'VGSkillFrame is free. It teaches your AI assistant (Claude Code, Cursor, Antigravity…) Godot 4, lets it see your project and check its code with Godot’s real checker. One command to install; it shows up as a tab inside Godot.',
      btnDocs: 'View Documentation',
      btnGithub: 'View on GitHub',
      tabInstall: 'Install Global',
      tabGui: 'Web GUI',
      tabUpgradeCli: 'Upgrade CLI',
      tabUninstallCli: 'Uninstall CLI',
      tabScan: 'Scan Projects',
      tabUpdate: 'Update Projects',
      tabMcp: 'Connect MCP',
      tabRecord: 'Blackbox (Flight)'
    },
    problem: {
      eyebrow: 'The Problem vs The Solution',
      title: 'Making games with AI, before and after.',
      beforeTitle: 'Without VGSkillFrame',
      before1: 'You download addons and guides by hand, copying files between projects.',
      before2: 'The AI gives you Godot 3 code (yield, KinematicBody2D) that Godot 4 rejects.',
      before3: 'The AI can’t see your scenes or errors, so it guesses.',
      before4: 'No way to know which projects have old or broken tools.',
      afterTitle: 'With VGSkillFrame',
      after1: 'One command installs everything, verified so no damaged file gets into your project.',
      after2: 'Skills (manuals for the AI) that teach it how Godot 4 code is written.',
      after3: 'Your AI sees your scenes, checks the official Godot manual and runs its code through Godot’s checker.',
      after4: 'One command ("vgskillframe update --all") updates every project at once.'
    },
    features: {
      eyebrow: 'Features',
      headline: 'Everything you need for your Godot workflow.',
      sub: 'No complicated setup. New to this? Start with the easy guide.',
      card1: {
        title: 'Automated Project Scanner',
        desc: '"vgskillframe scan" finds all your Godot projects and tells you which have outdated tools.'
      },
      card2: {
        title: 'Your AI sees your project (MCP)',
        desc: 'Your AI can look at your scenes and settings, search the Godot 4.7 manual (offline) and check its code before handing it over.'
      },
      card3: {
        title: 'Curated Godot 4 AI Skills',
        desc: '9 manuals your AI reads before coding: Godot 4 syntax, state machines, multiplayer, shaders, saving, UI and more.'
      },
      card4: {
        title: 'Batch Project Updater',
        desc: '"vgskillframe update --all" updates the skills and addon in all your games at once.'
      },
      card5: {
        title: 'Safe installs',
        desc: 'Every file is verified (SHA-256) before it’s installed. It never writes outside your game folder.'
      },
      card6: {
        title: 'System Health Doctor ("vgskillframe doctor")',
        desc: 'Checks everything is installed correctly (Node.js, Godot and its version) and tells you what’s missing.'
      }
    },
    how: {
      eyebrow: 'Step by Step',
      headline: 'Three steps and you’re done.',
      step1Title: '1. Install CLI globally',
      step1Desc: 'With Node.js installed, paste into a terminal: "npm i -g @francisiv/vgskillframe". Works on Windows, macOS and Linux.',
      step2Title: '2. Initialize or scan your workspace',
      step2Desc: 'Inside your game folder, run "vgskillframe init". It adds the Godot tab and connects your AI.',
      step3Title: '3. Your AI agent now masters Godot',
      step3Desc: 'Ask your AI as usual. It now reads the skills, looks at your project and checks its code with Godot.'
    },
    docs: {
      eyebrow: 'Complete Guide',
      title: 'Official Documentation',
      sub: 'Learn how to install, configure, and leverage the full power of VGSkillFrame (Videogame Skill Frame).',
      tabCli: 'CLI Commands',
      tabMcp: 'Configure MCP',
      tabSkills: 'Skills Catalog',
      tabPlugin: 'Godot Plugin'
    }
  }
};
