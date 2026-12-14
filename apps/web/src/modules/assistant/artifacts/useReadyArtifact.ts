import type { AssistantArtifact } from '@erxes/core-contract';
import { useFormat } from 'erxes-ui';
import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { csvRows } from './csvRows';
import type { ReadyArtifact } from './downloads';
import { reportBody } from './report/page';
import { escapeHtml, isPage } from './reportDocument';
import { useReferenceLabels } from './useReferenceLabels';

const csvCell = (cell: string) =>
  /[",\n\r]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell;

/** A report's page body, with each record reference read as the record's name. */
const usePageBody = (
  artifact: AssistantArtifact,
  named: ReturnType<typeof useReferenceLabels>['named'],
) => {
  const { t } = useTranslation('assistant');
  const format = useFormat();

  if (artifact.format === 'html') return named(artifact.content, escapeHtml);

  if (artifact.format !== 'report') return '';

  // Empty when the report cannot be read: there is then no page to show, save or publish.
  return (
    reportBody(artifact, {
      format,
      named,
      words: {
        data: t('artifact.chart-data', 'View the numbers'),
        steps: {
          trigger: t('artifact.step.trigger', 'When'),
          if: t('artifact.step.if', 'If'),
          action: t('artifact.step.action', 'Then'),
          wait: t('artifact.step.wait', 'Wait'),
        },
      },
    }) ?? ''
  );
};

/** A file ready to show, copy, download and publish: its references read as names. */
export const useReadyArtifact = (
  artifact: AssistantArtifact,
  printed: RefObject<HTMLElement | null>,
) => {
  const { named, pending } = useReferenceLabels(artifact.content);
  const html = usePageBody(artifact, named);

  // A page saved or published while a record's name is still looked up would keep
  // "Unavailable" for good, so until then there is no page to take.
  const page = pending ? '' : html;

  const rows =
    artifact.format === 'csv'
      ? csvRows(artifact.content).map((row) => row.map((cell) => named(cell)))
      : [];

  const ready: ReadyArtifact = {
    title: artifact.title,
    filename: artifact.filename,
    content:
      artifact.format === 'csv'
        ? rows.map((row) => row.map(csvCell).join(',')).join('\r\n')
        : named(artifact.content),
    html: () => (isPage(artifact.format) ? page : (printed.current?.innerHTML ?? '')),
  };

  return { ready, rows, html };
};
