import { useState, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from 'erxes-ui/components/button';
import { Dialog } from 'erxes-ui/components/dialog';
import { Input } from 'erxes-ui/components/input';

// The field is mounted only while the dialog is open, so it starts from the saved caption.
const CaptionForm = ({
  caption,
  onSave,
}: {
  caption: string;
  onSave: (caption: string) => void;
}) => {
  const { t } = useTranslation('ui', { keyPrefix: 'editor' });
  const [draft, setDraft] = useState(caption);

  const save = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSave(draft.trim());
  };

  return (
    <form onSubmit={save}>
      <Dialog.Header>
        <Dialog.Title>{t('edit-caption', 'Edit caption')}</Dialog.Title>
        <Dialog.Description>
          {t('caption-hint', 'Shown under the picture, and read out for it.')}
        </Dialog.Description>
      </Dialog.Header>
      <Input
        aria-label={t('caption', 'Caption')}
        className="my-4"
        value={draft}
        maxLength={500}
        onChange={(event) => setDraft(event.target.value)}
      />
      <Dialog.Footer>
        <Dialog.Close render={<Button variant="outline" size="lg" />}>
          {t('cancel', 'Cancel')}
        </Dialog.Close>
        <Button size="lg" type="submit">
          {t('save-caption', 'Save')}
        </Button>
      </Dialog.Footer>
    </form>
  );
};

/** Edits the caption of one picture in a gallery; Enter or Save keeps it, an empty one removes it. */
export const GalleryCaptionDialog = ({
  open,
  caption,
  onOpenChange,
  onSave,
}: {
  open: boolean;
  caption: string;
  onOpenChange: (open: boolean) => void;
  onSave: (caption: string) => void;
}) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <Dialog.Content>
      {open && (
        <CaptionForm
          caption={caption}
          onSave={(next) => {
            onSave(next);
            onOpenChange(false);
          }}
        />
      )}
    </Dialog.Content>
  </Dialog>
);
