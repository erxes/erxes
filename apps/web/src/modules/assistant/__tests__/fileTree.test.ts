import { describe, expect, it } from 'vite-plus/test';
import {
  extensionOf,
  firstFileIn,
  formattedJson,
  isFresh,
  previewKindOf,
  type TreeNode,
  treeOf,
} from '../files/fileTree';
import { agentFileAt, LONG_AGO } from './agentFile';

type Drawn = string | [string, Drawn[]];

/** The tree as names: a file's, or a folder's with what is in it. */
const drawn = (nodes: TreeNode[]): Drawn[] =>
  nodes.map((node) => (node.kind === 'file' ? node.name : [node.name, drawn(node.children)]));

const FILES = [
  'readme.md',
  'reports/2026-12/orders-summary.csv',
  'reports/2026-12/morning-brief.md',
  'notes/playbook.md',
  'notes/old/2025/plan.md',
].map((path) => agentFileAt(path));

describe('the tree of files', () => {
  it('lists folders, then files, and draws a folder that only leads to another as one row', () => {
    expect(drawn(treeOf(FILES))).toEqual([
      ['notes', [['old / 2025', ['plan.md']], 'playbook.md']],
      ['reports / 2026-12', ['morning-brief.md', 'orders-summary.csv']],
      'readme.md',
    ]);
  });

  it('gives each folder the path of the deepest one it stands for', () => {
    expect(treeOf(FILES).map(({ path }) => path)).toEqual([
      'notes',
      'reports/2026-12',
      'readme.md',
    ]);
  });

  it('orders numbered names by their number', () => {
    const files = ['week-10.md', 'week-9.md'].map((path) => agentFileAt(path));

    expect(drawn(treeOf(files))).toEqual(['week-9.md', 'week-10.md']);
  });

  it('keeps the files whose path has the search', () => {
    expect(drawn(treeOf(FILES, ' Brief '))).toEqual([['reports / 2026-12', ['morning-brief.md']]]);
    expect(drawn(treeOf(FILES, 'notes/'))).toEqual([
      ['notes', [['old / 2025', ['plan.md']], 'playbook.md']],
    ]);
    expect(treeOf(FILES, 'invoice')).toEqual([]);
  });

  it('opens first the file at the top', () => {
    expect(firstFileIn(treeOf(FILES))?.path).toBe('notes/old/2025/plan.md');
    expect(firstFileIn([])).toBeNull();
  });
});

describe('a file of the tree', () => {
  it('is fresh for a day, or when a sub-agent wrote it', () => {
    const written = Date.parse(LONG_AGO);
    const hour = 60 * 60 * 1000;
    const file = { writtenBySubagent: null, updatedAt: LONG_AGO };

    expect(isFresh(file, written + 23 * hour)).toBe(true);
    expect(isFresh(file, written + 25 * hour)).toBe(false);
    expect(isFresh({ ...file, writtenBySubagent: 'Score leads' }, written + 25 * hour)).toBe(true);
  });

  it('has the extension of its name, not of its folder', () => {
    expect(extensionOf('v1.2/Brief.MD')).toBe('md');
    expect(extensionOf('v1.2/brief')).toBe('');
    expect(extensionOf('.env')).toBe('');
  });

  it.each([
    ['chart.png', 'image/png', 'picture'],
    ['logo.svg', 'image/svg+xml', 'text'],
    ['notes.md', 'text/plain', 'markdown'],
    ['notes', 'text/markdown', 'markdown'],
    ['leads.json', 'application/octet-stream', 'json'],
    ['orders.csv', 'text/csv', 'text'],
  ])('previews %s (%s) as %s', (path, contentType, kind) => {
    expect(previewKindOf({ path, contentType })).toBe(kind);
  });

  it('lays out JSON, and leaves a cut one as it is', () => {
    expect(formattedJson('{"a":1}')).toBe('{\n  "a": 1\n}');
    expect(formattedJson('{"a":')).toBe('{"a":');
  });
});
