import type { StudioTheme, StudioTone } from './types';

export interface Palette {
  bg: string;
  surface: string;
  raised: string;
  sunk: string;
  border: string;
  borderStrong: string;
  ink: string;
  muted: string;
  accent: string;
  accent2: string;
  accentSoft: string;
  accentOn: string;
  dot: string;
  glow: string;
  series: readonly string[];
  tones: Record<StudioTone, { fg: string; bg: string; border: string }>;
}

const DARK_TONES: Palette['tones'] = {
  neutral: { fg: '#d6ccc2', bg: 'rgba(214,204,194,0.12)', border: 'rgba(214,204,194,0.22)' },
  info: { fg: '#7cc0ff', bg: 'rgba(124,192,255,0.14)', border: 'rgba(124,192,255,0.32)' },
  good: { fg: '#5eead4', bg: 'rgba(94,234,212,0.14)', border: 'rgba(94,234,212,0.32)' },
  warning: { fg: '#fbbf24', bg: 'rgba(251,191,36,0.15)', border: 'rgba(251,191,36,0.32)' },
  bad: { fg: '#fb7185', bg: 'rgba(251,113,133,0.14)', border: 'rgba(251,113,133,0.32)' },
};

const LIGHT_TONES: Palette['tones'] = {
  neutral: { fg: '#57534e', bg: 'rgba(87,83,78,0.09)', border: 'rgba(87,83,78,0.18)' },
  info: { fg: '#1d4ed8', bg: 'rgba(29,78,216,0.1)', border: 'rgba(29,78,216,0.24)' },
  good: { fg: '#047857', bg: 'rgba(4,120,87,0.1)', border: 'rgba(4,120,87,0.24)' },
  warning: { fg: '#b45309', bg: 'rgba(180,83,9,0.11)', border: 'rgba(180,83,9,0.26)' },
  bad: { fg: '#be123c', bg: 'rgba(190,18,60,0.1)', border: 'rgba(190,18,60,0.24)' },
};

export const STUDIO_THEMES: Record<StudioTheme, Palette> = {
  obsidian: {
    bg: '#131110',
    surface: 'linear-gradient(180deg, #211d1a 0%, #191614 100%)',
    raised: '#28231f',
    sunk: '#0e0d0c',
    border: 'rgba(245, 232, 214, 0.11)',
    borderStrong: 'rgba(245, 232, 214, 0.2)',
    ink: '#f7f2eb',
    muted: '#a89f96',
    accent: '#eb7a3a',
    accent2: '#f4b553',
    accentSoft: 'rgba(235, 122, 58, 0.16)',
    accentOn: '#17110d',
    dot: 'rgba(245, 232, 214, 0.11)',
    glow: 'rgba(235, 122, 58, 0.22)',
    series: ['#eb7a3a', '#34d399', '#f4b553', '#60a5fa', '#f472b6', '#38bdf8'],
    tones: DARK_TONES,
  },
  paper: {
    bg: '#f4efe7',
    surface: 'linear-gradient(180deg, #fffdf9 0%, #faf6ee 100%)',
    raised: '#ffffff',
    sunk: '#ebe4d8',
    border: 'rgba(42, 32, 24, 0.11)',
    borderStrong: 'rgba(42, 32, 24, 0.2)',
    ink: '#1f1a16',
    muted: '#6b625a',
    accent: '#cc5224',
    accent2: '#df8c26',
    accentSoft: 'rgba(204, 82, 36, 0.11)',
    accentOn: '#fffdf9',
    dot: 'rgba(42, 32, 24, 0.12)',
    glow: 'rgba(204, 82, 36, 0.12)',
    series: ['#cc5224', '#0f8c66', '#d4861c', '#2563eb', '#c0267d', '#0284c7'],
    tones: LIGHT_TONES,
  },
  midnight: {
    bg: '#0b1020',
    surface: 'linear-gradient(180deg, #131c33 0%, #0f1629 100%)',
    raised: '#1a2542',
    sunk: '#080c18',
    border: 'rgba(186, 212, 255, 0.12)',
    borderStrong: 'rgba(186, 212, 255, 0.22)',
    ink: '#f1f5ff',
    muted: '#94a3c4',
    accent: '#f59e0b',
    accent2: '#38bdf8',
    accentSoft: 'rgba(245, 158, 11, 0.16)',
    accentOn: '#0b1020',
    dot: 'rgba(186, 212, 255, 0.11)',
    glow: 'rgba(56, 189, 248, 0.18)',
    series: ['#f59e0b', '#38bdf8', '#34d399', '#a78bfa', '#fb7185', '#facc15'],
    tones: DARK_TONES,
  },
};

export const FONT_SANS = 'Inter, ui-sans-serif, system-ui, -apple-system, sans-serif';

export const FONT_MONO = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

export const formatChartNumber = (value: number, unit?: string) => {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';

  const compact =
    abs >= 1_000_000_000
      ? `${(abs / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}B`
      : abs >= 1_000_000
        ? `${(abs / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
        : abs >= 10_000
          ? `${(abs / 1_000).toFixed(1).replace(/\.0$/, '')}K`
          : abs.toLocaleString('en-US', { maximumFractionDigits: 1 });

  if (!unit) return `${sign}${compact}`;

  const trimmed = unit.trim();

  if (trimmed === '%' || trimmed.length > 2)
    return `${sign}${compact}${trimmed === '%' ? '%' : ` ${trimmed}`}`;

  return `${sign}${trimmed}${compact}`;
};
