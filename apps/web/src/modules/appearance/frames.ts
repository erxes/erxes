import type { Appearance } from '@erxes/core-contract/authAppearance';

type FrameColor = Appearance['frameColor'];

type FrameEffect = 'aurora' | 'snow' | 'petals';

/** How a frame paints: its ground in light and dark themes, plus a theme's motion and swatch. */
export interface FrameStyle {
  light: string;
  dark: string;
  effect?: FrameEffect;
  swatch?: string;
}

/** Plain frame colours. */
export const FRAME_COLORS = {
  indigo: {
    light: 'oklch(0.9 0.045 277)',
    dark: 'color-mix(in oklab, var(--primary) 55%, black)',
  },
  graphite: { light: 'oklch(0.92 0.004 270)', dark: 'oklch(0.27 0.005 270)' },
  forest: { light: 'oklch(0.91 0.035 160)', dark: 'oklch(0.32 0.045 160)' },
  plum: { light: 'oklch(0.91 0.035 330)', dark: 'oklch(0.3 0.06 330)' },
} satisfies Partial<Record<FrameColor, FrameStyle>>;

/** Animated themes. */
const FRAME_THEMES = {
  erxes: {
    light: 'oklch(0.94 0.03 277)',
    dark: 'oklch(0.22 0.08 277)',
    effect: 'aurora',
    swatch:
      'linear-gradient(135deg, oklch(0.55 0.25 295), oklch(0.6 0.15 220), oklch(0.55 0.22 340))',
  },
  'new-year': {
    light: 'linear-gradient(180deg, oklch(0.95 0.02 240), oklch(0.89 0.04 240))',
    dark: 'linear-gradient(180deg, oklch(0.22 0.06 255), oklch(0.3 0.07 240))',
    effect: 'snow',
  },
  'march-8': {
    light: 'linear-gradient(180deg, oklch(0.95 0.025 350), oklch(0.9 0.05 10))',
    dark: 'linear-gradient(180deg, oklch(0.3 0.08 350), oklch(0.36 0.1 10))',
    effect: 'petals',
  },
} satisfies Partial<Record<FrameColor, FrameStyle>>;

type FixedFrame = keyof typeof FRAME_COLORS | keyof typeof FRAME_THEMES;

const FRAMES: Record<FixedFrame, FrameStyle> = { ...FRAME_COLORS, ...FRAME_THEMES };

/** `seasonal`: New Year from 15 December to 10 January, March 8 from 1 to 10 March, else erxes. */
export const seasonOf = (date = new Date()): FixedFrame => {
  const month = date.getMonth() + 1;
  const day = date.getDate();

  if ((month === 12 && day >= 15) || (month === 1 && day <= 10)) return 'new-year';

  if (month === 3 && day <= 10) return 'march-8';

  return 'erxes';
};

export const resolveFrameStyle = (color: FrameColor, date = new Date()): FrameStyle =>
  FRAMES[color === 'seasonal' ? seasonOf(date) : color];

/** The custom properties `.frame-fill` reads, so the ground follows the light or dark theme. */
export const frameFillVars = (style: FrameStyle): Record<`--${string}`, string> => ({
  '--frame-light': style.light,
  '--frame-dark': style.dark,
});
