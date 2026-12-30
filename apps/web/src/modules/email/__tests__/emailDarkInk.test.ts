// @vitest-environment happy-dom
import { DEFAULT_EXTENSIONS } from '@maily-to/core/extensions';
import { Editor } from '@tiptap/react';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { darkSurfaceColor, parseCssColor, styleColors, surfaceFromColor } from '../emailColors';
import { adaptHtmlFragmentForDark, EmailDarkInk } from '../emailDarkInk';
import { EmailTableStyle } from '../emailTable';

let editor: Editor | undefined;

const editorWith = (html: string) => {
  editor = new Editor({
    extensions: [
      ...DEFAULT_EXTENSIONS.filter(({ name }) => name !== 'style'),
      EmailTableStyle,
      EmailDarkInk,
    ],
    content: html,
  });

  return editor;
};

afterEach(() => editor?.destroy());

describe('email color adaptation for dark mode', () => {
  it('parses hex, rgb, hsl and named colors and ignores theme keywords', () => {
    expect(parseCssColor('#111827')).toEqual({ r: 17, g: 24, b: 39, a: 1 });
    expect(parseCssColor('#000')).toEqual({ r: 0, g: 0, b: 0, a: 1 });
    expect(parseCssColor('rgb(17, 24, 39)')).toEqual({ r: 17, g: 24, b: 39, a: 1 });
    expect(parseCssColor('rgba(255 255 255 / 50%)')).toEqual({ r: 255, g: 255, b: 255, a: 0.5 });
    expect(parseCssColor('hsl(220 50% 20%)')).toEqual({ r: 26, g: 43, b: 77, a: 1 });
    expect(parseCssColor('black')).toEqual({ r: 0, g: 0, b: 0, a: 1 });
    expect(parseCssColor('lightblue')).toEqual({ r: 173, g: 216, b: 230, a: 1 });
    expect(parseCssColor('constructor')).toBeNull();
    expect(parseCssColor('__proto__')).toBeNull();
    expect(parseCssColor('transparent')).toBeNull();
    expect(parseCssColor('var(--foreground)')).toBeNull();
  });

  it('classifies painted backgrounds and leaves transparent fills on the canvas', () => {
    expect(surfaceFromColor('#f9fafb')).toBe('light');
    expect(surfaceFromColor('#f0fdf4')).toBe('light');
    expect(surfaceFromColor('lightblue')).toBe('light');
    expect(surfaceFromColor('#18181b')).toBe('dark');
    expect(surfaceFromColor('url(https://example.invalid/bg.png)')).toBe('painted');
    expect(surfaceFromColor('rgba(255, 255, 255, 0.2)')).toBeNull();
    expect(surfaceFromColor('transparent')).toBeNull();
    expect(styleColors('background: #fff url(data:image/png;base64,AA==); color: #111827')).toEqual(
      { color: '#111827', background: '#fff' },
    );
    expect(
      styleColors(
        'background-color: #fff !important; background-color: transparent; color: #111827',
      ),
    ).toEqual({ color: '#111827', background: '#fff' });
    expect(styleColors('background-color: #fff; background: transparent; color: #111827')).toEqual({
      color: '#111827',
      background: 'transparent',
    });
  });

  it('lifts dark neutral and chromatic ink while keeping already-readable colors unchanged', () => {
    expect(darkSurfaceColor('#000000')).toBe('var(--foreground)');
    expect(darkSurfaceColor('#111827')).toBe('var(--foreground)');
    expect(darkSurfaceColor('#374151')).toBe('var(--foreground)');
    expect(darkSurfaceColor('#6b7280')).toBe('var(--muted-foreground)');
    expect(darkSurfaceColor('#1e3a8a')).toMatch(/^hsl\(224 \d+% 74%\)$/);
    expect(darkSurfaceColor('#dc2626')).toMatch(/^hsl\(0 \d+% 72%\)$/);
    expect(darkSurfaceColor('#22c55e')).toBeNull();
    expect(darkSurfaceColor('#ffffff')).toBeNull();
  });

  it('decorates dark inline text in the editor without mutating the stored document', () => {
    const view = editorWith(`
      <p style="color: #111827">Order total: <span style="color: #0000ee">33,000</span></p>
      <table>
        <tr>
          <th style="background-color: #f9fafb; color: #111827">Product</th>
          <td style="border: 1px solid #e5e7eb; color: #1f2937">Tea</td>
        </tr>
        <tr>
          <td style="background-color: #f0fdf4">Painted cell</td>
          <td><span style="color: #22c55e">Paid</span></td>
        </tr>
      </table>
    `);

    const dom = view.view.dom;
    const paragraph = dom.querySelector('p');
    const blueSpan = dom.querySelector<HTMLElement>('span[data-mly-dark-ink]');
    const header = dom.querySelector('th');
    const cells = [...dom.querySelectorAll('td')];

    expect(paragraph?.hasAttribute('data-mly-dark-ink')).toBe(true);
    expect(paragraph?.style.getPropertyValue('--mly-dark-ink')).toBe('var(--foreground)');
    expect(blueSpan?.style.getPropertyValue('--mly-dark-ink')).toMatch(/^hsl\(240 /);

    // Light-painted header keeps its dark ink untouched.
    expect(header?.hasAttribute('data-mly-dark-ink')).toBe(false);
    expect(header?.hasAttribute('data-mly-light-surface')).toBe(false);

    // Unpainted body cell with dark ink adapts; painted cell without ink pins dark ink.
    expect(cells[0]?.hasAttribute('data-mly-dark-ink')).toBe(true);
    expect(cells[1]?.hasAttribute('data-mly-light-surface')).toBe(true);
    expect(cells[1]?.style.getPropertyValue('--mly-light-ink')).toBe('#111827');

    // Already-bright color stays untouched.
    expect(cells[2]?.querySelector('[data-mly-dark-ink]')).toBeNull();

    // Decorations never mutate the stored ProseMirror JSON.
    const stored = JSON.stringify(view.getJSON());

    expect(stored).not.toContain('data-mly-dark-ink');
    expect(stored).not.toContain('--mly-dark-ink');
    expect(stored).toContain('#111827');
  });

  it('restores dark ink inside a painted light header inherited from a dark-ink table', () => {
    const view = editorWith(`
      <table style="color: #111827">
        <tr>
          <th style="background-color: #f9fafb">Product</th>
          <td>Tea</td>
        </tr>
      </table>
    `);

    const dom = view.view.dom;
    const table = dom.querySelector('table');
    const header = dom.querySelector('th');

    expect(table?.hasAttribute('data-mly-dark-ink')).toBe(true);
    expect(header?.hasAttribute('data-mly-light-surface')).toBe(true);
    expect(header?.style.getPropertyValue('--mly-light-ink')).toBe('#111827');
  });

  it('adapts sanitized HTML fragments identically for shadow-DOM previews', () => {
    const template = document.createElement('template');

    template.innerHTML = `
      <p style="color: #111827">Summary</p>
      <p data-footer style="color: #6b7280">Footer</p>
      <table>
        <tr>
          <th bgcolor="#f9fafb" style="color: #111827">Item</th>
          <td style="color: #333">Coffee</td>
          <td bgcolor="#f0fdf4">Promo</td>
        </tr>
      </table>
    `;

    adaptHtmlFragmentForDark(template.content);

    const paragraphs = [...template.content.querySelectorAll('p')];
    const header = template.content.querySelector('th');
    const cells = [...template.content.querySelectorAll('td')];

    expect(paragraphs[0]?.hasAttribute('data-mly-dark-ink')).toBe(true);
    expect(paragraphs[1]?.hasAttribute('data-mly-dark-ink')).toBe(false);
    expect(header?.hasAttribute('data-mly-dark-ink')).toBe(false);
    expect(cells[0]?.hasAttribute('data-mly-dark-ink')).toBe(true);
    expect(cells[1]?.hasAttribute('data-mly-light-surface')).toBe(true);
  });

  it('handles prototype names, named light backgrounds, image fallbacks and unchanged explicit colors', () => {
    const view = editorWith(`
      <p style="color: constructor">Safe</p>
      <p style="color: #f97316"><mark style="background-color: #fef08a">Orange highlight</mark></p>
      <p style="background: lightblue; color: #111827">Light blue</p>
      <p style="background: #fff url(https://example.invalid/bg.png); color: #111827">Fallback</p>
      <p style="background-color: #fff !important; background-color: transparent; color: #111827">Important</p>
    `);

    const paragraphs = [...view.view.dom.querySelectorAll('p')];
    const mark = paragraphs[1]?.querySelector('mark');

    expect(paragraphs[0]?.hasAttribute('data-mly-dark-ink')).toBe(false);
    expect(paragraphs[1]?.hasAttribute('data-mly-dark-ink')).toBe(false);
    expect(mark?.hasAttribute('data-mly-light-surface')).toBe(false);
    expect(paragraphs[2]?.hasAttribute('data-mly-dark-ink')).toBe(false);
    expect(paragraphs[3]?.hasAttribute('data-mly-dark-ink')).toBe(false);
    expect(paragraphs[4]?.hasAttribute('data-mly-dark-ink')).toBe(false);

    const template = document.createElement('template');

    template.innerHTML = `
      <p style="color: #f97316"><mark style="background-color: #fef08a">Orange</mark></p>
      <p style="background: lightblue; color: #111827">Light blue</p>
      <p style="background: #fff url(https://example.invalid/bg.png); color: #111827">Fallback</p>
      <p style="background-color: #fff !important; background-color: transparent; color: #111827">Important</p>
    `;

    adaptHtmlFragmentForDark(template.content);

    const previewParagraphs = [...template.content.querySelectorAll('p')];
    const previewMark = previewParagraphs[0]?.querySelector('mark');

    expect(previewMark?.hasAttribute('data-mly-light-surface')).toBe(false);
    expect(previewParagraphs[1]?.hasAttribute('data-mly-dark-ink')).toBe(false);
    expect(previewParagraphs[2]?.hasAttribute('data-mly-dark-ink')).toBe(false);
    expect(previewParagraphs[3]?.hasAttribute('data-mly-dark-ink')).toBe(false);
  });

  it('preserves inherited ink across inherit/currentColor and restores light blocks inside painted or dark parents', () => {
    const html = `
      <table style="color: #111827">
        <tr>
          <td style="color: inherit"><p style="background: #fff">Inherited</p></td>
          <td style="color: currentColor"><p style="background: #fff">Current</p></td>
          <td style="background: url(https://example.invalid/bg.png)"><p style="background: #fff">Painted parent</p></td>
          <td style="background: #1f2937"><p style="background: #fff">Dark parent</p></td>
        </tr>
      </table>
      <p style="color: #111827"><span style="color: inherit; background-color: #fef08a">Mark inherit</span></p>
    `;

    const view = editorWith(html);
    const editorParagraphs = [...view.view.dom.querySelectorAll<HTMLElement>('td p')];
    const editorMark = view.view.dom.querySelector<HTMLElement>('p span[data-mly-light-surface]');

    for (const paragraph of editorParagraphs) {
      expect(paragraph.hasAttribute('data-mly-light-surface')).toBe(true);
      expect(paragraph.style.getPropertyValue('--mly-light-ink')).toBe('#111827');
    }

    expect(editorMark?.style.getPropertyValue('--mly-light-ink')).toBe('#111827');

    const template = document.createElement('template');

    template.innerHTML = html;
    adaptHtmlFragmentForDark(template.content);

    const previewParagraphs = [...template.content.querySelectorAll<HTMLElement>('td p')];
    const previewSpan = template.content.querySelector<HTMLElement>('p span');

    for (const paragraph of previewParagraphs) {
      expect(paragraph.hasAttribute('data-mly-light-surface')).toBe(true);
      expect(paragraph.style.getPropertyValue('--mly-light-ink')).toBe('#111827');
    }

    expect(previewSpan?.hasAttribute('data-mly-light-surface')).toBe(true);
    expect(previewSpan?.style.getPropertyValue('--mly-light-ink')).toBe('#111827');
  });
});
