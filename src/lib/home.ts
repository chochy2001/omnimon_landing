import { OMNIMON_VERSION, PUBLISHED_VERSION, RELEASE_DATE, RELEASE_DATE_ES } from '../consts';
import type { ConsentLocale } from './consent';

/** Version captured from the native desktop app with synthetic development data. */
export const HOME_SCREENSHOT_VERSION = '6.8.1';

export const HOME_SCREENSHOTS = [
  { id: 'overview', src: '/omnimon-screenshot.png', width: 2560, height: 1640,
    es: { alt: 'Panel general de OmniMon 6.8.1 con CPU, memoria y procesos ficticios', title: 'Panel general', caption: 'CPU, memoria y actividad del sistema.' },
    en: { alt: 'OmniMon 6.8.1 overview with CPU, memory and fictional processes', title: 'Overview', caption: 'CPU, memory and system activity.' } },
  { id: 'processes', src: '/screenshots/processes.webp', width: 2560, height: 1640,
    es: { alt: 'Tabla de procesos de OmniMon 6.8.1 con Safari, Xcode, Docker y node ficticios', title: 'Procesos', caption: 'Agrupa los procesos por aplicación para comparar el uso de CPU y memoria.' },
    en: { alt: 'OmniMon 6.8.1 process table with fictional Safari, Xcode, Docker and node entries', title: 'Processes', caption: 'Group processes by app to compare CPU and memory use.' } },
  { id: 'network', src: '/screenshots/network.webp', width: 1908, height: 974,
    es: { alt: 'Mapa de red de OmniMon 6.8.1 con conexiones ficticias e IPs de documentación', title: 'Mapa de red', caption: 'Sigue las conexiones de una aplicación hasta los equipos con los que se comunica.' },
    en: { alt: 'OmniMon 6.8.1 network map with fictional connections and documentation IPs', title: 'Network map', caption: 'Follow an app’s connections to see which hosts it talks to.' } },
  { id: 'zombie-killer', src: '/screenshots/zombie-killer.webp', width: 1520, height: 1240,
    es: { alt: 'Zombie Killer de OmniMon 6.8.1 con un candidato ficticio y confirmación manual', title: 'Zombie Killer', caption: 'Define umbrales de consumo y revisa cada proceso antes de confirmar su cierre.' },
    en: { alt: 'OmniMon 6.8.1 Zombie Killer with a fictional candidate and manual confirmation', title: 'Zombie Killer', caption: 'Set usage thresholds and review each flagged process before you close it.' } },
] as const;

export type HomeCopy = {
  lang: ConsentLocale;
  title: string;
  description: string;
  badgeNew: string;
  versionWord: string;
  releaseWord: string;
  releaseDate: string;
  h1: string;
  lead: string;
  ctaDownload: string;
  ctaDocs: string;
  platformsValue: string;
  snapshotKicker: string;
  snapshotCta: string;
  releaseKicker: string;
  releaseH2: string;
  highlights: { title: string; description: string }[];
  flowKicker: string;
  flowH2: string;
  flowNote: string;
  flowItems: { title: string; description: string }[];
  downloadKicker: string;
  downloadH2: string;
  downloadLead: string;
  artifacts: { platform: string; name: string; description: string }[];
  brewKicker: string;
  shaKicker: string;
  sponsorsTitle: string;
  sponsorsBody: string;
  sponsorsCta: string;
  faqKicker: string;
  faqH2: string;
  faqs: { question: string; answer: string }[];
  footerCopy: string;
  navBlog: string;
  navDocs: string;
  navDownload: string;
  screenshotAlt: string;
};

const v = OMNIMON_VERSION;

export const homeCopy: Record<ConsentLocale, HomeCopy> = {
  es: {
    lang: 'es',
    title: `OmniMon ${v} | Monitor de procesos, CPU, memoria y red`,
    description: `Descubre qué aplicaciones consumen más CPU y memoria, revisa sus conexiones y configura alertas con OmniMon ${v} en macOS, Windows y Linux.`,
    badgeNew: 'Nuevo',
    versionWord: 'Versión',
    releaseWord: 'Release',
    releaseDate: RELEASE_DATE_ES,
    h1: 'Descubre qué frena tu equipo.',
    lead: 'Con OmniMon puedes ver qué aplicaciones consumen más CPU y memoria, revisar sus conexiones de red y configurar alertas de consumo.',
    ctaDownload: 'Descargar última versión',
    ctaDocs: 'Ver documentación',
    platformsValue: 'macOS, Windows y Linux',
    snapshotKicker: 'Vista del release',
    snapshotCta: 'Notas de la versión',
    releaseKicker: `Release ${v}`,
    releaseH2: 'Control sobre los procesos y la IA',
    highlights: [
      {
        title: 'Memory Guard en macOS',
        description:
          'Este servicio opcional cierra procesos huérfanos que cumplen los criterios de inactividad y llevan al menos una hora abiertos.',
      },
      {
        title: 'Alertas de consumo',
        description:
          'Zombie Killer señala procesos con uso alto y sostenido de CPU o memoria. Puedes proteger los que necesitas mantener abiertos.',
      },
      {
        title: 'Privacidad en la IA',
        description:
          'Activa el modo de privacidad para sustituir nombres por seudónimos antes de enviar contexto al proveedor de IA.',
      },
      {
        title: 'Presupuesto diario de IA',
        description:
          'El chat, los análisis de procesos y la validación de claves comparten un límite diario de solicitudes.',
      },
    ],
    flowKicker: 'Herramientas de terminal',
    flowH2: 'Diagnóstico por línea de comandos',
    flowNote:
      'La CLI y la TUI no vienen en las descargas: el DMG, el cask de Homebrew, el MSI, el AppImage, el .deb y el .rpm traen solo la app de escritorio. Para usarlas, compílalas desde la carpeta v4 del código fuente.',
    flowItems: [
      {
        title: 'cargo run -p cli -- tui',
        description: 'Vista interactiva de procesos, ranking y actividad del sistema en vivo.',
      },
      {
        title: 'cargo run -p cli -- doctor',
        description: 'Comprueba la salud del sistema y el estado de los controladores nativos.',
      },
      {
        title: 'cargo run -p cli -- status --format json',
        description: 'Obtén el estado del sistema en JSON para usarlo en tus scripts.',
      },
    ],
    downloadKicker: 'Descarga e instalación',
    downloadH2: 'Descarga OmniMon',
    downloadLead: `Elige tu sistema para descargar la versión v${PUBLISHED_VERSION}. Antes de instalar, compara el hash SHA-256 del archivo con el publicado en GitHub.`,
    artifacts: [
      {
        platform: 'macOS',
        name: 'Universal DMG',
        description: 'Para Mac con procesador Intel o Apple Silicon.',
      },
      {
        platform: 'Windows',
        name: 'MSI oficial',
        description: 'Instala la aplicación con el asistente de Windows.',
      },
      {
        platform: 'Linux',
        name: 'AppImage portable',
        description: 'Ejecuta la aplicación sin instalar paquetes.',
      },
    ],
    brewKicker: 'Homebrew',
    shaKicker: 'Verificación SHA-256',
    sponsorsTitle: 'GitHub Sponsors',
    sponsorsBody:
      'Si OmniMon te ahorra tiempo, puedes sostener el proyecto desde GitHub Sponsors.',
    sponsorsCta: 'Apoyar en GitHub Sponsors',
    faqKicker: 'FAQ',
    faqH2: 'Preguntas frecuentes',
    faqs: [
      {
        question: '¿Qué incluye OmniMon?',
        answer:
          'Incluye Memory Guard para macOS, Zombie Killer, controles de privacidad y uso de IA, y mejoras en la protección de claves.',
      },
      {
        question: '¿En qué plataformas funciona OmniMon?',
        answer:
          'macOS, Windows y Linux. Las descargas traen la app de escritorio. La CLI y la TUI se compilan desde el código fuente.',
      },
      {
        question: '¿La IA es obligatoria?',
        answer: 'No. Puedes usarlo como monitor sin IA, o activar proveedores cuando los necesites.',
      },
      {
        question: '¿Cómo verifico una descarga?',
        answer: 'Busca el nombre del archivo en SHA256SUMS.txt y compara su hash con el que calculaste. Si difieren, evita instalarlo.',
      },
    ],
    footerCopy: 'OmniMon. Open source bajo MIT.',
    navBlog: 'Blog',
    navDocs: 'Docs',
    navDownload: 'Descargar',
    screenshotAlt: HOME_SCREENSHOTS[0].es.alt,
  },
  en: {
    lang: 'en',
    title: `OmniMon ${v} | Process, CPU, memory and network monitor`,
    description: `Find out which apps use the most CPU and memory, inspect their connections and set alerts with OmniMon ${v} for macOS, Windows and Linux.`,
    badgeNew: 'New',
    versionWord: 'Version',
    releaseWord: 'Release',
    releaseDate: RELEASE_DATE,
    h1: 'See what slows your computer down.',
    lead: 'Use OmniMon to find the apps using the most CPU and memory, inspect their network connections and set usage alerts.',
    ctaDownload: 'Download latest',
    ctaDocs: 'Read the docs',
    platformsValue: 'macOS, Windows, and Linux',
    snapshotKicker: 'Release snapshot',
    snapshotCta: 'Release notes',
    releaseKicker: `Release ${v}`,
    releaseH2: 'Process controls and optional AI',
    highlights: [
      {
        title: 'Memory Guard on macOS',
        description:
          'This optional service closes eligible orphan processes that are idle and at least an hour old.',
      },
      {
        title: 'Usage alerts',
        description:
          'Zombie Killer flags sustained CPU or memory use. Add processes you rely on to the protected list.',
      },
      {
        title: 'AI privacy mode',
        description:
          'Turn on privacy mode to replace names with pseudonyms before sharing context with an AI provider.',
      },
      {
        title: 'Daily AI budget',
        description:
          'Chat, process analysis and API key checks share a daily request limit.',
      },
    ],
    flowKicker: 'Terminal tools',
    flowH2: 'Run diagnostics from the command line',
    flowNote:
      'The CLI and TUI are not part of the downloads: the DMG, Homebrew cask, MSI, AppImage, .deb and .rpm ship the desktop app only. To use them, build them from the v4 folder of the source code.',
    flowItems: [
      {
        title: 'cargo run -p cli -- tui',
        description: 'Interactive view of processes, ranking, and live system activity.',
      },
      {
        title: 'cargo run -p cli -- doctor',
        description: 'Check system health and native driver status.',
      },
      {
        title: 'cargo run -p cli -- status --format json',
        description: 'Get system status as JSON for use in scripts.',
      },
    ],
    downloadKicker: 'Download and install',
    downloadH2: 'Download OmniMon',
    downloadLead: `Choose your operating system to download v${PUBLISHED_VERSION}. Before installing, compare the file’s SHA-256 hash with the one published on GitHub.`,
    artifacts: [
      {
        platform: 'macOS',
        name: 'Universal DMG',
        description: 'For Macs with Apple silicon or Intel processors.',
      },
      {
        platform: 'Windows',
        name: 'Official MSI',
        description: 'Install the desktop app with the Windows installer.',
      },
      {
        platform: 'Linux',
        name: 'Portable AppImage',
        description: 'Run the app without installing packages.',
      },
    ],
    brewKicker: 'Homebrew',
    shaKicker: 'SHA-256 verification',
    sponsorsTitle: 'GitHub Sponsors',
    sponsorsBody: 'If OmniMon saves you time, you can fund fixes and releases on GitHub Sponsors.',
    sponsorsCta: 'Sponsor on GitHub',
    faqKicker: 'FAQ',
    faqH2: 'Frequently asked questions',
    faqs: [
      {
        question: 'What does OmniMon include?',
        answer:
          'Memory Guard for macOS, Zombie Killer, AI privacy mode, a daily AI budget, and keyring hardening.',
      },
      {
        question: 'Which platforms does OmniMon support?',
        answer:
          'macOS, Windows, and Linux. The downloads ship the desktop app. The CLI and TUI are built from source.',
      },
      {
        question: 'Is AI required?',
        answer: 'No. Use it as a monitor without AI, or turn providers on when you need them.',
      },
      {
        question: 'How do I verify a download?',
        answer: 'Find the file name in SHA256SUMS.txt and compare its hash with the one you computed. If they differ, do not install the file.',
      },
    ],
    footerCopy: 'OmniMon. Open source under MIT.',
    navBlog: 'Blog',
    navDocs: 'Docs',
    navDownload: 'Download',
    screenshotAlt: HOME_SCREENSHOTS[0].en.alt,
  },
};
