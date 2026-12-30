import type { AgentFile } from '@erxes/core-contract';
import { IconFolderOpen, IconRefresh, IconSearch, IconUpload } from '@tabler/icons-react';
import { Button, Empty, IconTip, InputGroup, ScrollArea, Spinner } from 'erxes-ui';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryState } from '~/components/QueryState';
import { useFileDrop } from '../useFileDrop';
import { DropOverlay } from '../ComposerAttachments';
import { FileTree } from './FileTree';
import { treeOf } from './fileTreeModel';
import { useAgentFiles, useUploadFiles } from './useAgentFiles';

/** Opens the system's file picker. The input stays in the page: a test or a browser fills it. */
const useFilePicker = (onPick: (files: File[]) => void) => {
  const input = useRef<HTMLInputElement>(null);

  return {
    open: () => input.current?.click(),
    field: (
      <input
        ref={input}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          const picked = [...(event.target.files ?? [])];

          event.target.value = '';

          if (picked.length) onPick(picked);
        }}
      />
    ),
  };
};

const TopBar = ({
  refreshing,
  uploading,
  search,
  onSearch,
  onRefresh,
  onUpload,
}: {
  refreshing: boolean;
  uploading: boolean;
  search: string;
  onSearch: (search: string) => void;
  onRefresh: () => void;
  onUpload: () => void;
}) => {
  const { t } = useTranslation('assistant');
  const refresh = t('files.refresh', 'Refresh');
  const find = t('files.search', 'Search files');
  const upload = t('files.upload', 'Upload files');

  return (
    <div className="flex shrink-0 items-center gap-1 border-b p-2">
      <IconTip label={refresh}>
        <Button
          variant="ghost"
          size="icon"
          tone="muted"
          aria-label={refresh}
          disabled={refreshing}
          onClick={onRefresh}
        >
          <IconRefresh className={refreshing ? 'animate-spin' : undefined} />
        </Button>
      </IconTip>
      <InputGroup className="min-w-0 flex-1">
        <InputGroup.Addon>
          <IconSearch aria-hidden />
        </InputGroup.Addon>
        <InputGroup.Input
          type="search"
          aria-label={find}
          placeholder={find}
          value={search}
          onChange={(event) => onSearch(event.target.value)}
        />
      </InputGroup>
      <IconTip label={uploading ? t('files.uploading', 'Uploading…') : upload}>
        <Button
          variant="ghost"
          size="icon"
          tone="muted"
          aria-label={upload}
          disabled={uploading}
          onClick={onUpload}
        >
          {uploading ? <Spinner size="sm" /> : <IconUpload />}
        </Button>
      </IconTip>
    </div>
  );
};

const NoFiles = ({ uploading, onUpload }: { uploading: boolean; onUpload: () => void }) => {
  const { t } = useTranslation('assistant');

  return (
    <Empty size="sm">
      <Empty.Header>
        <Empty.Media variant="icon">
          <IconFolderOpen />
        </Empty.Media>
        <Empty.Title>{t('files.empty', 'No files yet')}</Empty.Title>
        <Empty.Description>
          {t(
            'files.empty-text',
            'Files you upload here can be read in every chat. Files the agent writes in your chats show up here too.',
          )}
        </Empty.Description>
      </Empty.Header>
      <Empty.Content>
        <Button variant="outline" size="sm" disabled={uploading} onClick={onUpload}>
          <IconUpload />
          {t('files.upload', 'Upload files')}
        </Button>
      </Empty.Content>
    </Empty>
  );
};

/**
 * The files of an AI employee (`actsAs`), or without one of the member's assistant: those people
 * uploaded for every chat and those its chats with the member wrote, as a tree.
 */
export const AgentFilesView = ({
  actsAs,
  agentName,
  onOpen,
}: {
  actsAs?: string | undefined;
  agentName: string;
  /** Opens a file picked from the tree, or the first of those just uploaded. */
  onOpen: (file: AgentFile) => void;
}) => {
  const { t } = useTranslation('assistant');
  const files = useAgentFiles(actsAs);
  const [search, setSearch] = useState('');
  const upload = useUploadFiles(actsAs, onOpen);
  const add = (picked: File[]) => upload.mutate(picked);
  const picker = useFilePicker(add);
  const { over, onDragOver, onDragLeave, onDrop } = useFileDrop(add, !upload.isPending);
  const zone = { onDragOver, onDragLeave, onDrop };

  return (
    <section
      {...zone}
      aria-label={t('files.of', "{{name}}'s files", { name: agentName })}
      className="relative flex min-h-0 min-w-0 flex-1 flex-col"
    >
      <DropOverlay shown={over} label={t('files.drop', 'Drop files to upload them')} />
      {picker.field}
      <TopBar
        refreshing={files.isRefetching}
        uploading={upload.isPending}
        search={search}
        onSearch={setSearch}
        onRefresh={() => void files.refetch()}
        onUpload={picker.open}
      />
      <QueryState
        query={files}
        isEmpty={(data) => data.length === 0}
        empty={<NoFiles uploading={upload.isPending} onUpload={picker.open} />}
      >
        {(data) => {
          const nodes = treeOf(data, search);

          return nodes.length ? (
            <ScrollArea className="min-h-0 flex-1" fitWidth>
              <nav aria-label={t('files.title', 'Files')} className="p-2">
                <FileTree nodes={nodes} searching={search.trim() !== ''} onOpen={onOpen} />
              </nav>
            </ScrollArea>
          ) : (
            <p className="p-6 text-center text-sm text-muted-foreground">
              {t('files.no-match', 'No files match your search')}
            </p>
          );
        }}
      </QueryState>
    </section>
  );
};
