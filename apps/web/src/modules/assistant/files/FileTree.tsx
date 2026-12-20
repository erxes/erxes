import { IconChevronDown, IconChevronRight } from '@tabler/icons-react';
import { cn } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileIcon } from './FileIcon';
import { type FileNode, type FolderNode, isFresh, type TreeNode } from './fileTree';

const ROW =
  'flex h-7 w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-md px-2 text-left text-sm outline-none hover:bg-accent focus-visible:shadow-focus';

interface TreeProps {
  selectedId: string | undefined;
  onSelect: (id: string) => void;
  isOpen: (path: string) => boolean;
  onToggle: (path: string) => void;
}

const FileRow = ({
  node: { name, path, file },
  selectedId,
  onSelect,
}: Pick<TreeProps, 'selectedId' | 'onSelect'> & { node: FileNode }) => {
  const { t } = useTranslation('assistant');
  const selected = file.id === selectedId;

  return (
    <button
      type="button"
      title={path}
      aria-current={selected || undefined}
      onClick={() => onSelect(file.id)}
      className={cn(ROW, selected && 'bg-primary/10 font-medium hover:bg-primary/10')}
    >
      <FileIcon path={path} className={cn(selected && 'text-primary-text')} />
      <span className="min-w-0 flex-1 truncate">{name}</span>
      {isFresh(file) && (
        <span className="size-1.5 shrink-0 rounded-full bg-primary">
          <span className="sr-only">{t('files.new', 'New')}</span>
        </span>
      )}
    </button>
  );
};

const FolderRow = ({
  node: { name, path },
  open,
  onToggle,
}: Pick<TreeProps, 'onToggle'> & { node: FolderNode; open: boolean }) => {
  const Caret = open ? IconChevronDown : IconChevronRight;

  return (
    <button
      type="button"
      title={path}
      aria-expanded={open}
      onClick={() => onToggle(path)}
      className={cn(ROW, 'text-muted-foreground')}
    >
      <Caret aria-hidden className="size-4 shrink-0" />
      <span className="min-w-0 truncate">{name}</span>
    </button>
  );
};

const Nodes = ({ nodes, nested, ...tree }: TreeProps & { nodes: TreeNode[]; nested: boolean }) => (
  <ul className={cn('flex flex-col gap-px', nested && 'ml-4 border-l pl-1.5')}>
    {nodes.map((node) => {
      if (node.kind === 'file') {
        return (
          <li key={`file:${node.path}`}>
            <FileRow node={node} selectedId={tree.selectedId} onSelect={tree.onSelect} />
          </li>
        );
      }

      const open = tree.isOpen(node.path);

      return (
        <li key={`folder:${node.path}`}>
          <FolderRow node={node} open={open} onToggle={tree.onToggle} />
          {open && <Nodes nodes={node.children} nested {...tree} />}
        </li>
      );
    })}
  </ul>
);

/** Folders and files, every folder open until it is folded; a search opens them all. */
export const FileTree = ({
  nodes,
  searching,
  selectedId,
  onSelect,
}: Pick<TreeProps, 'selectedId' | 'onSelect'> & { nodes: TreeNode[]; searching: boolean }) => {
  const [folded, setFolded] = useState<string[]>([]);

  return (
    <Nodes
      nodes={nodes}
      nested={false}
      selectedId={selectedId}
      onSelect={onSelect}
      isOpen={(path) => searching || !folded.includes(path)}
      onToggle={(path) =>
        setFolded((current) =>
          current.includes(path) ? current.filter((at) => at !== path) : [...current, path],
        )
      }
    />
  );
};
