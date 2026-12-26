import {
  IconBraces,
  IconChartBar,
  IconCode,
  IconFile,
  IconFileSpreadsheet,
  IconFileText,
  IconFileTypePdf,
  IconMarkdown,
  IconPhoto,
  IconTable,
} from '@tabler/icons-react';
import { cn } from 'erxes-ui';
import { extensionOf } from './fileTreeModel';

const ICONS: Partial<Record<string, typeof IconFile>> = {
  report: IconChartBar,
  json: IconBraces,
  md: IconMarkdown,
  csv: IconTable,
  xlsx: IconFileSpreadsheet,
  pdf: IconFileTypePdf,
  png: IconPhoto,
  jpg: IconPhoto,
  jpeg: IconPhoto,
  webp: IconPhoto,
  gif: IconPhoto,
  html: IconCode,
  txt: IconFileText,
  log: IconFileText,
  docx: IconFileText,
};

export const FileIcon = ({ path, className }: { path: string; className?: string }) => {
  const Icon = ICONS[extensionOf(path)] ?? IconFile;

  return <Icon aria-hidden className={cn('size-4 shrink-0 text-muted-foreground', className)} />;
};
