import type { AgentFile } from '@erxes/core-contract';
import { useRef } from 'react';
import { QueryState } from '~/components/QueryState';
import { ArtifactPreview, DownloadMenu, FileScroll } from '../artifacts/artifactParts';
import { useReadyArtifact } from '../artifacts/useReadyArtifact';
import { FileHeader, type PreviewProps } from './FileHeader';
import { useFileContent } from './useAgentFiles';

/** The report a file keeps the source of, titled by the file's name. */
const reportOf = ({ path }: AgentFile, content: string) => {
  const name = path.slice(path.lastIndexOf('/') + 1).replace(/\.report$/, '');

  return {
    format: 'report' as const,
    title: name.replaceAll('-', ' '),
    filename: `${name}.html`,
    content,
  };
};

/** A report among an agent's files: drawn as its page, and downloaded as one. */
export const ReportFile = ({ file, onDeleted }: PreviewProps) => {
  const page = useRef<HTMLDivElement>(null);
  const content = useFileContent(file);
  const report = reportOf(file, content.data?.previewable ? content.data.text : '');
  const { ready, rows, html } = useReadyArtifact(report, page);

  return (
    <>
      <FileHeader
        file={file}
        onDeleted={onDeleted}
        download={<DownloadMenu artifact={report} ready={ready} />}
      />
      <QueryState query={content}>
        {() => (
          <FileScroll format="report">
            <div ref={page}>
              <ArtifactPreview artifact={report} rows={rows} html={html} />
            </div>
          </FileScroll>
        )}
      </QueryState>
    </>
  );
};
