// @vitest-environment happy-dom
import { DEFAULT_EXTENSIONS } from '@maily-to/core/extensions';
import { addRowAfter } from '@tiptap/pm/tables';
import { Editor } from '@tiptap/react';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { cellBackground, EmailTableStyle, setBackground } from '../emailTable';

const GRID = 'border: 1px solid #e5e7eb';

let editor: Editor | undefined;

/** The email editor with this HTML pasted in, the cursor in the first cell. */
const editorWith = (html: string) => {
  editor = new Editor({
    extensions: [...DEFAULT_EXTENSIONS.filter(({ name }) => name !== 'style'), EmailTableStyle],
    content: html,
  });

  editor.commands.focus('start');

  return editor;
};

/** Each cell's stored style, in reading order. */
const stylesIn = ({ state }: Editor) => {
  const styles: unknown[] = [];

  state.doc.descendants(({ type, attrs }) => {
    if (type.name === 'tableCell' || type.name === 'tableHeader') styles.push(attrs.style);
  });

  return styles;
};

const PASTED = '<table><tr><td>a</td><td style="padding: 4px">b</td></tr></table>';

afterEach(() => editor?.destroy());

describe('a table in an email', () => {
  it('has borders when added here, and keeps its own look when pasted', () => {
    expect(stylesIn(editorWith(PASTED))[0]).not.toContain('border');

    const added = editorWith('<p></p>');

    added.commands.insertContent({
      type: 'table',
      content: [
        { type: 'tableRow', content: [{ type: 'tableCell', content: [{ type: 'paragraph' }] }] },
      ],
    });

    expect(stylesIn(added)).toEqual([expect.stringContaining(GRID)]);
  });

  it('gives a row added to it borders', () => {
    const table = editorWith(PASTED);

    addRowAfter(table.state, table.view.dispatch);

    expect(stylesIn(table).slice(2)).toEqual([
      expect.stringContaining(GRID),
      expect.stringContaining(GRID),
    ]);
  });

  it('paints a row in hex with dark text, and takes both off again', () => {
    const table = editorWith(PASTED);
    const before = stylesIn(table);

    setBackground('#f0fdf4', 'row')(table.state, table.view.dispatch);

    expect(stylesIn(table)[1]).toContain('background-color: #f0fdf4; color: #111827');
    expect(cellBackground(table.state)).toBe('#f0fdf4');

    setBackground(null, 'table')(table.state, table.view.dispatch);

    expect(cellBackground(table.state)).toBe('');
    expect(stylesIn(table).map((style) => String(style).replace(/;$/, ''))).toEqual(
      before.map((style) => String(style).replace(/;$/, '')),
    );
  });
});
