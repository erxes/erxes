type Rgba = { r: number; g: number; b: number; a: number };

const CSS_NAMED_COLORS_LIST =
  'aliceblue:#f0f8ff antiquewhite:#faebd7 aqua:#00ffff aquamarine:#7fffd4 azure:#f0ffff ' +
  'beige:#f5f5dc bisque:#ffe4c4 black:#000000 blanchedalmond:#ffebcd blue:#0000ff ' +
  'blueviolet:#8a2be2 brown:#a52a2a burlywood:#deb887 cadetblue:#5f9ea0 chartreuse:#7fff00 ' +
  'chocolate:#d2691e coral:#ff7f50 cornflowerblue:#6495ed cornsilk:#fff8dc crimson:#dc143c ' +
  'cyan:#00ffff darkblue:#00008b darkcyan:#008b8b darkgoldenrod:#b8860b darkgray:#a9a9a9 ' +
  'darkgreen:#006400 darkgrey:#a9a9a9 darkkhaki:#bdb76b darkmagenta:#8b008b darkolivegreen:#556b2f ' +
  'darkorange:#ff8c00 darkorchid:#9932cc darkred:#8b0000 darksalmon:#e9967a darkseagreen:#8fbc8f ' +
  'darkslateblue:#483d8b darkslategray:#2f4f4f darkslategrey:#2f4f4f darkturquoise:#00ced1 ' +
  'darkviolet:#9400d3 deeppink:#ff1493 deepskyblue:#00bfff dimgray:#696969 dimgrey:#696969 ' +
  'dodgerblue:#1e90ff firebrick:#b22222 floralwhite:#fffaf0 forestgreen:#228b22 fuchsia:#ff00ff ' +
  'gainsboro:#dcdcdc ghostwhite:#f8f8ff gold:#ffd700 goldenrod:#daa520 gray:#808080 ' +
  'green:#008000 greenyellow:#adff2f grey:#808080 honeydew:#f0fff0 hotpink:#ff69b4 ' +
  'indianred:#cd5c5c indigo:#4b0082 ivory:#fffff0 khaki:#f0e68c lavender:#e6e6fa ' +
  'lavenderblush:#fff0f5 lawngreen:#7cfc00 lemonchiffon:#fffacd lightblue:#add8e6 ' +
  'lightcoral:#f08080 lightcyan:#e0ffff lightgoldenrodyellow:#fafad2 lightgray:#d3d3d3 ' +
  'lightgreen:#90ee90 lightgrey:#d3d3d3 lightpink:#ffb6c1 lightsalmon:#ffa07a ' +
  'lightseagreen:#20b2aa lightskyblue:#87cefa lightslategray:#778899 lightslategrey:#778899 ' +
  'lightsteelblue:#b0c4de lightyellow:#ffffe0 lime:#00ff00 limegreen:#32cd32 linen:#faf0e6 ' +
  'magenta:#ff00ff maroon:#800000 mediumaquamarine:#66cdaa mediumblue:#0000cd ' +
  'mediumorchid:#ba55d3 mediumpurple:#9370db mediumseagreen:#3cb371 mediumslateblue:#7b68ee ' +
  'mediumspringgreen:#00fa9a mediumturquoise:#48d1cc mediumvioletred:#c71585 midnightblue:#191970 ' +
  'mintcream:#f5fffa mistyrose:#ffe4e1 moccasin:#ffe4b5 navajowhite:#ffdead navy:#000080 ' +
  'oldlace:#fdf5e6 olive:#808000 olivedrab:#6b8e23 orange:#ffa500 orangered:#ff4500 ' +
  'orchid:#da70d6 palegoldenrod:#eee8aa palegreen:#98fb98 paleturquoise:#afeeee ' +
  'palevioletred:#db7093 papayawhip:#ffefd5 peachpuff:#ffdab9 peru:#cd853f pink:#ffc0cb ' +
  'plum:#dda0dd powderblue:#b0e0e6 purple:#800080 rebeccapurple:#663399 red:#ff0000 ' +
  'rosybrown:#bc8f8f royalblue:#4169e1 saddlebrown:#8b4513 salmon:#fa8072 sandybrown:#f4a460 ' +
  'seagreen:#2e8b57 seashell:#fff5ee sienna:#a0522d silver:#c0c0c0 skyblue:#87ceeb ' +
  'slateblue:#6a5acd slategray:#708090 slategrey:#708090 snow:#fffafa springgreen:#00ff7f ' +
  'steelblue:#4682b4 tan:#d2b48c teal:#008080 thistle:#d8bfd8 tomato:#ff6347 ' +
  'turquoise:#40e0d0 violet:#ee82ee wheat:#f5deb3 white:#ffffff whitesmoke:#f5f5f5 ' +
  'yellow:#ffff00 yellowgreen:#9acd32';

const NAMED_COLORS = new Map<string, string>(
  CSS_NAMED_COLORS_LIST.split(' ').map((entry) => {
    const [name = '', hex = ''] = entry.split(':');

    return [name, hex];
  }),
);

const TRANSPARENT_KEYWORDS = new Set([
  'transparent',
  'none',
  'inherit',
  'initial',
  'unset',
  'revert',
  'revert-layer',
]);

const BACKGROUND_LAYOUT_KEYWORDS = new Set([
  ...TRANSPARENT_KEYWORDS,
  'scroll',
  'fixed',
  'local',
  'left',
  'right',
  'top',
  'bottom',
  'center',
  'repeat',
  'no-repeat',
  'repeat-x',
  'repeat-y',
  'space',
  'round',
  'cover',
  'contain',
  'auto',
  'border-box',
  'padding-box',
  'content-box',
  'text',
]);

const IMPORTANT_RE = /\s*!important\s*$/i;

const LENGTH_OR_PERCENT_RE =
  /^[+-]?(?:\d+\.?\d*|\.\d+)(?:%|px|em|rem|vw|vh|vmin|vmax|cm|mm|in|pt|pc|ch|ex)?$/i;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const stripImportant = (raw: string) => ({
  important: IMPORTANT_RE.test(raw),
  value: raw.replace(IMPORTANT_RE, '').trim(),
});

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
  const cleaned = stripImportant(raw).value.toLowerCase();

  if (!cleaned) return null;

  const named = NAMED_COLORS.get(cleaned);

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
 * Classifies a painted background value. Transparent or translucent fills leave the canvas visible
 * and return null; concrete fills return `'light'` or `'dark'`; painted non-color fills (images,
 * gradients, CSS functions) return `'painted'`.
 */
export const surfaceFromColor = (
  raw: string | null | undefined,
): 'light' | 'dark' | 'painted' | null => {
  if (!raw) return null;

  const cleaned = stripImportant(raw).value.toLowerCase();

  if (!cleaned || TRANSPARENT_KEYWORDS.has(cleaned)) return null;

  const parsed = parseCssColor(cleaned);

  if (parsed) {
    if (parsed.a < 0.5) return null;

    return relativeLuminance(parsed) >= 0.35 ? 'light' : 'dark';
  }

  return 'painted';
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

const extractBackgroundValue = (raw: string): string => {
  const tokens = raw.match(/[a-z-]+\([^)]*\)|[^\s,/]+/gi);

  if (!tokens?.length) return 'transparent';

  const solid = tokens.find((token) => parseCssColor(token) !== null);

  if (solid) return solid;

  const painted = tokens.some(
    (token) =>
      !BACKGROUND_LAYOUT_KEYWORDS.has(token.toLowerCase()) && !LENGTH_OR_PERCENT_RE.test(token),
  );

  return painted ? raw : 'transparent';
};

type Declaration = { value: string | null; important: boolean };

const assignDeclaration = (
  current: Declaration,
  value: string | null,
  important: boolean,
): Declaration => (important || !current.important ? { value, important } : current);

/**
 * Resolves the effective `color` and `background(-color)` from an inline CSS style string,
 * respecting declaration order, `!important`, and `background` shorthand resets.
 */
export const styleColors = (
  style: unknown,
): { color: string | null; background: string | null } => {
  if (typeof style !== 'string' || !style.trim()) return { color: null, background: null };

  let color: Declaration = { value: null, important: false };
  let background: Declaration = { value: null, important: false };

  for (const part of style.split(/;(?![^()]*\))/)) {
    const colon = part.indexOf(':');

    if (colon === -1) continue;

    const property = part.slice(0, colon).trim().toLowerCase();
    const { value, important } = stripImportant(part.slice(colon + 1));

    if (!value) continue;

    if (property === 'color') {
      color = assignDeclaration(color, value, important);
    } else if (property === 'background-color') {
      background = assignDeclaration(background, value, important);
    } else if (property === 'background') {
      background = assignDeclaration(background, extractBackgroundValue(value), important);
    }
  }

  return { color: color.value, background: background.value };
};
