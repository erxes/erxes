/** A member's appearance value lists, kept as `./enums` is: one `as const` array each, no imports. */

/** Where a member's app tabs sit: a top bar, a bar on the edge of a frame, or a rail in a frame. */
export const APPEARANCE_LAYOUTS = ['default', 'notch', 'sidebar'] as const;

/** The frame edge the app tabs sit on: top or left (`start`), bottom or right (`end`). */
export const APPEARANCE_NAV_POSITIONS = ['start', 'end'] as const;

export const CORE_APP_PATHS = [
  'chat',
  'contacts',
  'products',
  'automations',
  'broadcasts',
  'reports',
  'objects',
] as const;

/** The frame's color: plain colors, animated themes, and `seasonal`, the theme for today's date. */
export const APPEARANCE_FRAME_COLORS = [
  'indigo',
  'graphite',
  'forest',
  'plum',
  'erxes',
  'new-year',
  'march-8',
  'seasonal',
] as const;
