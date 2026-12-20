import type { AgentFile } from '@erxes/core-contract';

export interface FileNode {
  kind: 'file';
  path: string;
  name: string;
  file: AgentFile;
}

export interface FolderNode {
  kind: 'folder';
  path: string;
  /** Its name, and those of the folders it only leads to: `reports / 2026-12`. */
  name: string;
  children: TreeNode[];
}

export type TreeNode = FileNode | FolderNode;

const byName = (a: TreeNode, b: TreeNode) =>
  a.name.localeCompare(b.name, undefined, { numeric: true });

const folderOf = (name: string, path: string, files: AgentFile[], depth: number): FolderNode => {
  const children = nodesAt(files, path, depth + 1);
  const [only] = children;

  return only?.kind === 'folder' && children.length === 1
    ? { ...only, name: `${name} / ${only.name}` }
    : { kind: 'folder', name, path, children };
};

/** The folders, then the files, `depth` folders down at `parent`, each by name. */
const nodesAt = (files: AgentFile[], parent: string, depth: number): TreeNode[] => {
  const folders = new Map<string, AgentFile[]>();
  const here: FileNode[] = [];

  for (const file of files) {
    const [name = '', ...below] = file.path.split('/').slice(depth);

    if (below.length) folders.set(name, [...(folders.get(name) ?? []), file]);
    else here.push({ kind: 'file', path: file.path, name, file });
  }

  return [
    ...[...folders]
      .map(([name, inside]) => folderOf(name, parent ? `${parent}/${name}` : name, inside, depth))
      .toSorted(byName),
    ...here.toSorted(byName),
  ];
};

/** The files as the tree draws them; with a search, those whose path has it. */
export const treeOf = (files: AgentFile[], search = '') => {
  const wanted = search.trim().toLowerCase();

  return nodesAt(
    wanted ? files.filter(({ path }) => path.toLowerCase().includes(wanted)) : files,
    '',
    0,
  );
};

/** The file at the top of the tree, which opens first. */
export const firstFileIn = (nodes: TreeNode[]): AgentFile | null => {
  const [first] = nodes;

  if (!first) return null;

  return first.kind === 'file' ? first.file : firstFileIn(first.children);
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Worth a dot in the tree: a sub-agent wrote it, or it is from the last 24 hours. */
export const isFresh = (
  { writtenBySubagent, updatedAt }: Pick<AgentFile, 'writtenBySubagent' | 'updatedAt'>,
  now = Date.now(),
) => writtenBySubagent !== null || Date.parse(updatedAt) > now - DAY_MS;

export const extensionOf = (path: string) => {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');

  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
};

const PICTURE = /^image\/(png|jpe?g|webp|gif)$/;

export type PreviewKind = 'picture' | 'markdown' | 'json' | 'text';

export const previewKindOf = ({
  path,
  contentType,
}: Pick<AgentFile, 'path' | 'contentType'>): PreviewKind => {
  const extension = extensionOf(path);

  if (PICTURE.test(contentType)) return 'picture';

  if (extension === 'md' || contentType === 'text/markdown') return 'markdown';

  return extension === 'json' || contentType === 'application/json' ? 'json' : 'text';
};

/** JSON laid out to read; as it is when it is cut short or not JSON. */
export const formattedJson = (text: string) => {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
};
