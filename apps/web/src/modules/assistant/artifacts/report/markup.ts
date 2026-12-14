import { escapeHtml } from '../reportDocument';

/** HTML that is safe to write into a page as it is. */
export interface Markup {
  readonly html: string;
}

type Part = Markup | string | number | false | null | undefined | readonly Part[];

/** HTML written elsewhere and already safe, such as a Markdown renderer's. */
export const raw = (text: string): Markup => ({ html: text });

const write = (part: Part): string => {
  if (part === null || part === undefined || part === false) return '';

  if (typeof part === 'string') return escapeHtml(part);

  if (typeof part === 'number') return String(part);

  return 'html' in part ? part.html : part.map(write).join('');
};

/** A template of HTML: every value written into it is escaped, unless it is markup itself. */
export const html = (strings: TemplateStringsArray, ...parts: Part[]): Markup =>
  raw(strings.map((text, at) => text + write(parts[at])).join(''));

/** A share of a whole as a CSS percentage, to two decimals. */
export const percent = (share: number) => `${Math.round(share * 100) / 100}%`;
