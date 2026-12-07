import { IconSend } from '@tabler/icons-react';
import { Button, Input } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AttachButton, UploadTile } from '~/modules/assistant/ComposerAttachments';
import type { Attachments } from '~/modules/assistant/useAttachments';
import { ONBOARDING_NS } from '../i18n';

export const ReplyBar = ({
  attachments,
  running,
  onSend,
}: {
  attachments: Attachments;
  running: boolean;
  onSend: (text: string, files: Attachments['files']) => void;
}) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const { t: tAssistant } = useTranslation('assistant');
  const [draft, setDraft] = useState('');
  const empty = draft.trim() === '' && attachments.files.length === 0;
  const blocked = running || attachments.uploading || empty;

  return (
    <div className="flex flex-col gap-2 border-t p-3">
      {attachments.items.length > 0 && (
        <ul aria-label={tAssistant('attach.tray', 'To send')} className="flex flex-wrap gap-1.5">
          {attachments.items.map((item) => (
            <UploadTile key={item.key} item={item} onRemove={() => attachments.remove(item.key)} />
          ))}
        </ul>
      )}
      <form
        className="flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();

          if (blocked) return;

          onSend(draft.trim() || t('attached-files'), attachments.files);
          setDraft('');
          attachments.clear();
        }}
      >
        <AttachButton attachments={attachments} disabled={running} />
        <Input
          value={draft}
          disabled={running}
          placeholder={t('reply-placeholder')}
          aria-label={t('reply-placeholder')}
          onChange={(event) => setDraft(event.target.value)}
        />
        <Button type="submit" size="sm" disabled={blocked}>
          <IconSend />
          {t('send-reply')}
        </Button>
      </form>
    </div>
  );
};
