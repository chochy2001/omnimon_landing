import { OMNIMON_VERSION, RELEASE_DATE, RELEASE_DATE_ES } from '../consts';

export type BlogPostPreview = {
  slug: string;
  title: string;
  date: string;
  summary: string;
};

export function buildReleaseSlug(version: string, locale: 'en' | 'es' = 'en'): string {
  const suffix = locale === 'es' ? '-es' : '';
  return `v${version.replaceAll('.', '-')}-release${suffix}`;
}

export const latestReleasePost: BlogPostPreview = {
  slug: buildReleaseSlug(OMNIMON_VERSION),
  title: `OmniMon v${OMNIMON_VERSION}: Tauri 2.13 and advisory updates`,
  date: RELEASE_DATE,
  summary:
    'Tauri desktop host, API, and CLI at 2.13, with Linux glib 0.22.11 for GHSA-wrw7-89jp-8q8g, url, cookie, and ed25519-dalek advisory updates, and the AI chat Send button restored after Cancel.',
};

export const latestReleasePostEs: BlogPostPreview = {
  slug: buildReleaseSlug(OMNIMON_VERSION, 'es'),
  title: `OmniMon v${OMNIMON_VERSION}: Tauri 2.13 y avisos de dependencias`,
  date: RELEASE_DATE_ES,
  summary:
    'Host, API y CLI de Tauri en 2.13, con glib 0.22.11 en Linux para GHSA-wrw7-89jp-8q8g, actualizaciones de url, cookie y ed25519-dalek, y el botón Enviar del chat de IA restaurado tras Cancelar.',
};

const publishedEnglishPosts: BlogPostPreview[] = [
  latestReleasePost,
  {
    slug: 'v6-8-1-release',
    title: 'OmniMon v6.8.1: Spanish UI Fixes & Patch Release',
    date: '5 Nov 2026',
    summary:
      'Rebuilt multiplatform installers carrying Spanish UI and network-alert orthography fixes, updated Cargo and desktop dependencies, and stricter CI Clippy and typecheck checks.',
  },
  {
    slug: 'v6-8-0-release',
    title: 'OmniMon v6.8.0: Memory Guard for macOS',
    date: '26 Oct 2026',
    summary:
      'Optional LaunchAgent that reaps idle leftover processes without touching Warp, Chrome, agent sessions, or Apple fseventsd. Complements the in-app Zombie Killer. Deterministic classifier with a prove table.',
  },
  {
    slug: 'v6-7-0-release',
    title: 'OmniMon v6.7.0: Zombie Killer & AI Safety Hardening',
    date: '17 Apr 2026',
    summary:
      'Zombie Killer engine, AI privacy mode, daily AI budget, keyring hardening, a DPI transparency badge, and a network-alerts evaluator refactor.',
  },
  {
    slug: 'v6-6-0-release',
    title: 'OmniMon v6.6.0: Windows Native Tabs & Dev Tooling',
    date: '17 Mar 2026',
    summary:
      'Native Windows browser tab detection via UI Automation, Bun across the toolchain, automated dev scripts, and cross-platform stability fixes.',
  },
  {
    slug: 'v6-5-0-release',
    title: 'OmniMon v6.5.0: Smart Kill & Charts Fix',
    date: '12 Mar 2026',
    summary:
      'Smart kill dialog with browser tab names, AI safety check, dynamic charts, unified theme system, and tabs visible in basic mode.',
  },
  {
    slug: 'v6-4-1-release',
    title: 'OmniMon v6.4.1: Reality Fix Release',
    date: '11 Mar 2026',
    summary:
      'Solid UI colors, Lucide icons, real AI streaming via SSE, full i18n, Pro Mode, and stronger test coverage.',
  },
];

const publishedSpanishPosts: BlogPostPreview[] = [
  latestReleasePostEs,
  {
    slug: 'v6-8-1-release-es',
    title: 'OmniMon v6.8.1: Correcciones de Ortografía y Parche',
    date: '5 Nov 2026',
    summary:
      'Instaladores multiplataforma recompilados con correcciones de ortografía en español en la UI y alertas de red, dependencias actualizadas en Cargo y desktop, y checks más estrictos en CI.',
  },
  {
    slug: 'v6-8-0-release-es',
    title: 'OmniMon v6.8.0: Memory Guard para macOS',
    date: '26 Oct 2026',
    summary:
      'LaunchAgent opcional que cierra leftovers idle sin tocar Warp, Chrome, sesiones de agentes ni fseventsd de Apple. Complementa el Zombie Killer de la app. Clasificador determinista con tabla prove.',
  },
  {
    slug: 'v6-7-0-release-es',
    title: 'OmniMon v6.7.0: Zombie Killer y Endurecimiento de IA',
    date: '17 Abr 2026',
    summary:
      'Motor Zombie Killer, modo de privacidad de IA, presupuesto diario, endurecimiento del keyring y refactor del evaluador de alertas de red.',
  },
  {
    slug: 'v6-6-0-release-es',
    title: 'OmniMon v6.6.0: Tabs Nativos en Windows y Herramientas de Desarrollo',
    date: '17 Mar 2026',
    summary:
      'Detección nativa de pestañas en Windows, integración Bun, scripts de desarrollo y correcciones multiplataforma.',
  },
  {
    slug: 'v6-5-0-release-es',
    title: 'OmniMon v6.5.0: Kill Inteligente y Gráficas Corregidas',
    date: '12 Mar 2026',
    summary:
      'Diálogo de kill inteligente, consulta IA, gráficas dinámicas, temas unificados y pestañas visibles en modo básico.',
  },
  {
    slug: 'v6-4-1-release-es',
    title: 'OmniMon v6.4.1: Reality Fix Release',
    date: '11 Mar 2026',
    summary:
      'Colores sólidos, iconos Lucide, streaming SSE, i18n completo, Modo Pro y más cobertura de pruebas.',
  },
];

export function publishedPosts(locale: 'en' | 'es'): BlogPostPreview[] {
  return locale === 'es' ? publishedSpanishPosts : publishedEnglishPosts;
}
