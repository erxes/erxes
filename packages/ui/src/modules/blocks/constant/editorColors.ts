/** The colors the editor's menus offer; `default` leaves it to the page that shows the text. */
export const EDITOR_COLORS = [
  'default',
  'gray',
  'brown',
  'red',
  'orange',
  'yellow',
  'green',
  'blue',
  'purple',
  'pink',
] as const;

export const COLOR_PROPS = ['textColor', 'backgroundColor'] as const;

/** What a color is for: a style of letters, and a prop of whole blocks and table cells. */
export type ColorProp = (typeof COLOR_PROPS)[number];
