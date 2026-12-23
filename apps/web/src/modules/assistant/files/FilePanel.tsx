import { useTranslation } from 'react-i18next';
import { QueryState } from '~/components/QueryState';
import { FilePreview } from './FilePreview';
import { useAgentFiles } from './useAgentFiles';

/** One of an agent's files in a tab of its own, as it is now: an agent may write it again. */
export const FilePanel = ({
  actsAs,
  fileId,
  onDeleted,
}: {
  actsAs: string | undefined;
  fileId: string;
  onDeleted: () => void;
}) => {
  const { t } = useTranslation('assistant');
  const files = useAgentFiles(actsAs);

  return (
    <QueryState query={files}>
      {(data) => {
        const file = data.find(({ id }) => id === fileId);

        return file ? (
          <FilePreview file={file} onDeleted={onDeleted} />
        ) : (
          <p className="p-6 text-center text-sm text-muted-foreground">
            {t('files.gone', 'This file was deleted.')}
          </p>
        );
      }}
    </QueryState>
  );
};
