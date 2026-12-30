type Rgba = { r: number; g: number; b: number; a: number };

const NAMED_COLORS: Record<string, string> = {
  aliceblue: '#f0f8ff',
  antiquewhite: '#faebd7',
  aqua: '#00ffff',
  azure: '#f0ffff',
  beige: '#f5f5dc',
  bisque: '#ffe4c4',
  black: '#000000',
  blue: '#0000ff',
  brown: '#a52a2a',
  cadetblue: '#5f9ea0',
  chocolate: '#d2691e',
  coral: '#ff7f50',
  cornsilk: '#fff8dc',
  crimson: '#dc143c',
  cyan: '#00ffff',
  darkblue: '#00008b',
  darkcyan: '#008b8b',
  darkgray: '#a9a9a9',
  darkgreen: '#006400',
  darkgrey: '#a9a9a9',
  darkmagenta: '#8b008b',
  darkolivegreen: '#556b2f',
  darkorchid: '#9932cc',
  darkred: '#8b0000',
  darkslateblue: '#483d8b',
  darkslategray: '#2f4f4f',
  darkslategrey: '#2f4f4f',
  darkviolet: '#9400d3',
  dimgray: '#696969',
  dimgrey: '#696969',
  firebrick: '#b22222',
  floralwhite: '#fffaf0',
  forestgreen: '#228b22',
  fuchsia: '#ff00ff',
  ghostwhite: '#f8f8ff',
  gold: '#ffd700',
  gray: '#808080',
  green: '#008000',
  grey: '#808080',
  honeydew: '#f0fff0',
  indigo: '#4b0082',
  ivory: '#fffff0',
  lavender: '#e6e6fa',
  lavenderblush: '#fff0f5',
  lemonchiffon: '#fffacd',
  lightgray: '#d3d3d3',
  lightgrey: '#d3d3d3',
  lightyellow: '#ffffe0',
  lime: '#00ff00',
  linen: '#faf0e6',
  magenta: '#ff00ff',
  maroon: '#800000',
  mediumblue: '#0000cd',
  midnightblue: '#191970',
  mintcream: '#f5fffa',
  mistyrose: '#ffe4e1',
  navy: '#000080',
  oldlace: '#fdf5e6',
  olive: '#808000',
  orange: '#ffa500',
  papayawhip: '#ffefd5',
  pink: '#ffc0cb',
  purple: '#800080',
  rebeccapurple: '#663399',
  red: '#ff0000',
  saddlebrown: '#8b4513',
  seagreen: '#2e8b57',
  seashell: '#fff5ee',
  sienna: '#a0522d',
  silver: '#c0c0c0',
  slateblue: '#6a5acd',
  slategray: '#708090',
  slategrey: '#708090',
  snow: '#fffafa',
  steelblue: '#4682b4',
  teal: '#008080',
  wheat: '#f5deb3',
  white: '#ffffff',
  whitesmoke: '#f5f5f5',
  yellow: '#ffff00',
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const parseAlpha = (raw: string | undefined): number | null => {
  if (!raw) return 1;

  const trimmed = raw.trim();
  const value = trimmed.endsWith('%') ? Number(trimmed.slice(0, -1)) / 100 : Number(trimmed);

  return Number.isFinite(value) ? clamp(value, 0, 1) : null;
};

const parseRgbChannel = (raw: string): number | null => {
  const trimmed = raw.trim();

  const value = trimmed.endsWith('%')
    ? (Number(trimmed.slice(0, -1)) * 255) / 100
    : Number(trimmed);

  return Number.isFinite(value) ? clamp(Math.round(value), 0, 255) : null;
};

const parseHex = (hex: string): Rgba | null => {
  if (!/^[\da-f]+$/i.test(hex)) return null;

  if (hex.length === 3 || hex.length === 4) {
    const channel = (index: number) => Number.parseInt(hex.slice(index, index + 1).repeat(2), 16);
    const a = hex.length === 4 ? channel(3) / 255 : 1;

    return { r: channel(0), g: channel(1), b: channel(2), a };
  }

  if (hex.length === 6 || hex.length === 8) {
    const r = Number.parseInt(hex.slice(0, 2), 16);
    const g = Number.parseInt(hex.slice(2, 4), 16);
    const b = Number.parseInt(hex.slice(4, 6), 16);
    const a = hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) / 255 : 1;

    return { r, g, b, a };
  }

  return null;
};

const parseRgb = (args: string): Rgba | null => {
  const parts = args
    .replace('/', ' ')
    .split(/[\s,]+/)
    .filter(Boolean);

  if (parts.length < 3 || parts.length > 4) return null;

  const r = parseRgbChannel(parts[0] ?? '');
  const g = parseRgbChannel(parts[1] ?? '');
  const b = parseRgbChannel(parts[2] ?? '');
  const a = parseAlpha(parts[3]);

  return r === null || g === null || b === null || a === null ? null : { r, g, b, a };
};

const hslToRgb = (hue: number, saturation: number, lightness: number) => {
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const sector = (((hue % 360) + 360) % 360) / 60;
  const second = chroma * (1 - Math.abs((sector % 2) - 1));
  const match = lightness - chroma / 2;

  const [r, g, b] =
    sector < 1
      ? [chroma, second, 0]
      : sector < 2
        ? [second, chroma, 0]
        : sector < 3
          ? [0, chroma, second]
          : sector < 4
            ? [0, second, chroma]
            : sector < 5
              ? [second, 0, chroma]
              : [chroma, 0, second];

  return {
    r: Math.round((r + match) * 255),
    g: Math.round((g + match) * 255),
    b: Math.round((b + match) * 255),
  };
};

const parseHsl = (args: string): Rgba | null => {
  const parts = args
    .replace('/', ' ')
    .split(/[\s,]+/)
    .filter(Boolean);

  if (parts.length < 3 || parts.length > 4) return null;

  const hue = Number((parts[0] ?? '').replace(/deg$/i, ''));
  const sPart = parts[1] ?? '';
  const lPart = parts[2] ?? '';
  const a = parseAlpha(parts[3]);

  if (!Number.isFinite(hue) || !sPart.endsWith('%') || !lPart.endsWith('%') || a === null) {
    return null;
  }

  const s = clamp(Number(sPart.slice(0, -1)) / 100, 0, 1);
  const l = clamp(Number(lPart.slice(0, -1)) / 100, 0, 1);

  return Number.isFinite(s) && Number.isFinite(l) ? { ...hslToRgb(hue, s, l), a } : null;
};

/** Parses a concrete CSS color value; theme variables and keywords like transparent return null. */
export const parseCssColor = (raw: string): Rgba | null => {
  const cleaned = raw
    .replace(/\s*!important\s*$/i, '')
    .trim()
    .toLowerCase();

  if (!cleaned) return null;

  const named = NAMED_COLORS[cleaned];

  if (named) return parseHex(named.slice(1));

  if (cleaned.startsWith('#')) return parseHex(cleaned.slice(1));

  const rgbMatch = /^rgba?\(([^)]+)\)$/.exec(cleaned);

  if (rgbMatch?.[1]) return parseRgb(rgbMatch[1]);

  const hslMatch = /^hsla?\(([^)]+)\)$/.exec(cleaned);

  if (hslMatch?.[1]) return parseHsl(hslMatch[1]);

  return null;
};

const linearChannel = (channel: number) => {
  const unit = channel / 255;

  return unit <= 0.04045 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
};

const relativeLuminance = ({ r, g, b }: Rgba) =>
  0.2126 * linearChannel(r) + 0.7152 * linearChannel(g) + 0.0722 * linearChannel(b);

const rgbToHsl = ({ r, g, b }: Rgba) => {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const lightness = (max + min) / 2;

  if (delta === 0) return { h: 0, s: 0, l: lightness, chroma: 0 };

  const saturation = delta / (1 - Math.abs(2 * lightness - 1));

  const rawHue =
    max === rn
      ? ((gn - bn) / delta) % 6
      : max === gn
        ? (bn - rn) / delta + 2
        : (rn - gn) / delta + 4;

  return { h: Math.round((rawHue * 60 + 360) % 360), s: saturation, l: lightness, chroma: delta };
};

/**
 * Classifies a painted background color. Transparent or translucent fills leave the canvas visible
 * and return null; opaque fills return `'light'` or `'dark'` by relative luminance.
 */
export const surfaceFromColor = (raw: string | null | undefined): 'light' | 'dark' | null => {
  if (!raw) return null;

  const parsed = parseCssColor(raw);

  if (!parsed || parsed.a < 0.5) return null;

  return relativeLuminance(parsed) >= 0.35 ? 'light' : 'dark';
};

/**
 * Adapts a dark inline text color for a dark-mode canvas while keeping already-readable colors
 * untouched. Neutral dark inks map to the app's theme tokens; dark chromatic inks keep their hue
 * at a readable lightness.
 */
export const darkSurfaceColor = (raw: string | null | undefined): string | null => {
  if (!raw) return null;

  const parsed = parseCssColor(raw);

  if (!parsed || parsed.a <= 0.2) return null;

  const luminance = relativeLuminance(parsed);

  if (luminance >= 0.2) return null;

  const { h, s, l, chroma } = rgbToHsl(parsed);

  if (chroma < 0.15) return luminance < 0.08 ? 'var(--foreground)' : 'var(--muted-foreground)';

  const minLightness = h >= 200 && h <= 265 ? 0.74 : 0.72;
  const liftedL = Math.round(Math.max(l, minLightness) * 100);
  const liftedS = Math.round(Math.min(s, 0.85) * 100);

  return parsed.a < 0.99
    ? `hsl(${h} ${liftedS}% ${liftedL}% / ${Number(parsed.a.toFixed(2))})`
    : `hsl(${h} ${liftedS}% ${liftedL}%)`;
};

const extractBackgroundToken = (value: string): string | null => {
  if (/url\(|gradient\(/i.test(value)) return null;

  const tokens = value
    .replace(/\s*!important\s*$/i, '')
    .trim()
    .match(/(?:rgba?|hsla?)\([^)]+\)|[^\s]+/gi);

  if (!tokens) return null;

  return tokens.find((token) => parseCssColor(token) !== null) ?? null;
};

/** Reads the last declared `color` and `background(-color)` from an inline CSS style string. */
export const styleColors = (
  style: unknown,
): { color: string | null; background: string | null } => {
  if (typeof style !== 'string' || !style.trim()) return { color: null, background: null };

  let color: string | null = null;
  let background: string | null = null;

  for (const part of style.split(/;(?![^()]*\))/)) {
    const colon = part.indexOf(':');

    if (colon === -1) continue;

    const property = part.slice(0, colon).trim().toLowerCase();
    const value = part.slice(colon + 1).trim();

    if (property === 'color') {
      color = value || null;
    } else if (property === 'background-color') {
      background = value || null;
    } else if (property === 'background') {
      background = extractBackgroundToken(value);
    }
  }

  return { color, background };
};
