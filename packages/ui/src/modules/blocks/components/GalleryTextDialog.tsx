import { useId, useState, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from 'erxes-ui/components/button';
import { Dialog } from 'erxes-ui/components/dialog';
import { Input } from 'erxes-ui/components/input';
import { Label } from 'erxes-ui/components/label';
import type { GalleryImageText } from 'erxes-ui/modules/blocks/utils/galleryImages';

const TextField = ({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: string;
  onChange: (value: string) => void;
}) => {
  const id = useId();

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        aria-describedby={`${id}-hint`}
        value={value}
        maxLength={500}
        onChange={(event) => onChange(event.target.value)}
      />
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        {hint}
      </p>
    </div>
  );
};

// The fields are mounted only while the dialog is open, so they start from the saved text.
const TextForm = ({
  initialText,
  onSave,
}: {
  initialText: GalleryImageText;
  onSave: (text: GalleryImageText) => void;
}) => {
  const { t } = useTranslation('ui', { keyPrefix: 'editor' });
  const [draft, setDraft] = useState(initialText);

  const save = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSave({ caption: draft.caption.trim(), alt: draft.alt.trim() });
  };

  return (
    <form onSubmit={save}>
      <Dialog.Header>
        <Dialog.Title>{t('edit-image-text', 'Caption and alt text')}</Dialog.Title>
      </Dialog.Header>
      <div className="my-4 space-y-4">
        <TextField
          label={t('caption', 'Caption')}
          hint={t('caption-hint', 'Shown under the picture.')}
          value={draft.caption}
          onChange={(caption) => setDraft({ ...draft, caption })}
        />
        <TextField
          label={t('alt-text', 'Alt text')}
          hint={t('alt-hint', 'Read out for the picture; the caption is, without one.')}
          value={draft.alt}
          onChange={(alt) => setDraft({ ...draft, alt })}
        />
      </div>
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

/** Edits the caption and alt text of one picture in a gallery; an empty one is removed. */
export const GalleryTextDialog = ({
  open,
  text,
  onOpenChange,
  onSave,
}: {
  open: boolean;
  text: GalleryImageText;
  onOpenChange: (open: boolean) => void;
  onSave: (text: GalleryImageText) => void;
}) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <Dialog.Content aria-describedby={undefined}>
      {open && (
        <TextForm
          initialText={text}
          onSave={(next) => {
            onSave(next);
            onOpenChange(false);
          }}
        />
      )}
    </Dialog.Content>
  </Dialog>
);
