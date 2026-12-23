import { messageOf } from '@erxes/core-contract/client';
import { Spinner } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { ArtifactCanvas } from '~/modules/assistant/artifacts/ArtifactCanvas';
import { filesOf, messageOfFile } from './messageArtifacts';
import { PanelBack, PanelClose, PanelTitle } from './PanelTitle';
import { useMessage } from './useChat';

/** A file made with an answer, open beside the conversation; the answer's others are a click away. */
export const ArtifactPanel = ({
  channelId,
  fileKey,
  onShow,
  onClose,
}: {
  channelId: string;
  fileKey: string;
  onShow: (fileKey: string) => void;
  onClose: () => void;
}) => {
  const { t } = useTranslation('chat');
  const message = useMessage(messageOfFile(fileKey), channelId);
  const files = message.data ? filesOf(message.data) : [];
  const shown = files.find(({ key }) => key === fileKey);

  if (shown)
    return (
      <ArtifactCanvas
        files={files}
        shown={shown}
        onShow={({ key }) => onShow(key)}
        before={<PanelBack onClose={onClose} />}
        after={<PanelClose onClose={onClose} />}
      />
    );

  return (
    <>
      <PanelTitle title={t('file', 'File')} onClose={onClose} />
      {message.isPending && <Spinner className="mx-auto my-8" />}
      {message.isError && (
        <p role="alert" className="p-4 text-sm text-destructive-text">
          {messageOf(message.error)}
        </p>
      )}
      {message.isSuccess && (
        <p className="p-4 text-sm text-muted-foreground">
          {t('file-gone', 'This file was deleted with its message.')}
        </p>
      )}
    </>
  );
};
