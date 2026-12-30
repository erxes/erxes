// @vitest-environment happy-dom
import { DEFAULT_EXTENSIONS } from '@maily-to/core/extensions';
import { addRowAfter } from '@tiptap/pm/tables';
import { Editor } from '@tiptap/react';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { emailText } from '../emailDocument';
import {
  cellBackground,
  EmailTableStyle,
  insertTable,
  isRepeatedRow,
  setBackground,
} from '../emailTable';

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

const line = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });

const rowOf = (content: { type: string; text?: string; attrs?: Record<string, unknown> }) => ({
  type: 'tableRow',
  content: [{ type: 'tableCell', content: [{ type: 'paragraph', content: [content] }] }],
});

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

  it('knows the row that repeats, and leaves a line to write on under the table', () => {
    const added = editorWith('<p></p>');

    insertTable(added, {
      type: 'table',
      content: [
        rowOf({ type: 'text', text: 'Product' }),
        rowOf({ type: 'variable', attrs: { id: 'event.payload.lines.*.name', label: 'Product' } }),
      ],
    });

    expect(added.state.doc.toString()).toMatch(/\), paragraph\)+$/);

    const inRow = (name: string) => {
      let at = 0;

      added.state.doc.descendants((node, position) => {
        if (node.type.name === name) at = position;
      });
      added.commands.setTextSelection(at);

      return isRepeatedRow(added.state);
    };

    expect(inRow('variable')).toBe(true);
    expect(inRow('text')).toBe(false);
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

  it("keeps a pasted cell's own text color and picture", () => {
    const table = editorWith(
      `<table><tr><td style="color: #111827">a</td>
        <td style="background: #fff url(data:image/png;base64,AA==) no-repeat">b</td></tr></table>`,
    );

    setBackground(null, 'row')(table.state, table.view.dispatch);

    expect(stylesIn(table)).toEqual([
      'color: #111827',
      'background: #fff url(data:image/png;base64,AA==) no-repeat',
    ]);

    setBackground('#f0fdf4', 'row')(table.state, table.view.dispatch);

    expect(stylesIn(table)[1]).toBe(
      'background: #fff url(data:image/png;base64,AA==) no-repeat; background-color: #f0fdf4; color: #111827',
    );
  });

  it('paints a merged cell that reaches into the row', () => {
    const table = editorWith(
      '<table><tr><td rowspan="2">a</td><td>b</td></tr><tr><td>c</td></tr></table>',
    );

    table.state.doc.descendants((node, at) => {
      if (node.text === 'c') table.commands.setTextSelection(at);
    });

    setBackground('#f0fdf4', 'row')(table.state, table.view.dispatch);

    expect(stylesIn(table).map((style) => String(style).includes('#f0fdf4'))).toEqual([
      true,
      false,
      true,
    ]);
  });

  it('reads as text with a space between the lines of a cell', () => {
    expect(emailText({ type: 'tableCell', content: [line('one'), line('two')] })).toBe('one two');
  });
});
