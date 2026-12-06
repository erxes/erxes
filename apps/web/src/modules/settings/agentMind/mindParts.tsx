import type { Icon } from '@tabler/icons-react';
import { IconEye, IconPencil, IconTrash } from '@tabler/icons-react';
import { Badge, Button, Dialog, IconTip, Spinner } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

export const MindIcon = ({ icon: Glyph, size = 'md' }: { icon: Icon; size?: 'md' | 'lg' }) => (
  <span
    className={
      size === 'lg'
        ? 'flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary'
        : 'flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary'
    }
  >
    <Glyph className={size === 'lg' ? 'size-5' : 'size-4'} aria-hidden />
  </span>
);

export const AuthorBadge = ({ auto }: { auto: boolean }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'mind' });

  return (
    <Badge variant={auto ? 'info' : 'muted'} size="sm">
      {auto ? t('auto', 'Auto') : t('manual', 'Manual')}
    </Badge>
  );
};

export const MindCard = ({ children }: { children: ReactNode }) => (
  <li className="flex items-center gap-3 rounded-lg border border-border/70 bg-card px-3 py-2.5 transition-colors hover:bg-muted/40">
    {children}
  </li>
);

export const RowActions = ({
  editable,
  busy,
  onOpen,
  onRemove,
}: {
  editable: boolean;
  busy: boolean;
  onOpen: () => void;
  onRemove: () => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'mind' });
  const open = editable ? t('edit', 'Edit') : t('view', 'View');

  return (
    <span className="flex shrink-0 items-center gap-0.5">
      <IconTip label={open}>
        <Button variant="ghost" size="icon" disabled={busy} aria-label={open} onClick={onOpen}>
          {editable ? <IconPencil /> : <IconEye />}
        </Button>
      </IconTip>
      {editable && (
        <IconTip label={t('delete', 'Delete')}>
          <Button
            variant="ghost"
            size="icon"
            tone="destructive"
            disabled={busy}
            aria-label={t('delete', 'Delete')}
            onClick={onRemove}
          >
            <IconTrash />
          </Button>
        </IconTip>
      )}
    </span>
  );
};

export const MindDialogHeader = ({
  icon,
  title,
  tag,
}: {
  icon: Icon;
  title: string;
  tag?: string | undefined;
}) => (
  <div className="-mx-6 -mt-6 flex items-center gap-3 border-b px-6 py-4">
    <MindIcon icon={icon} size="lg" />
    <Dialog.Header className="min-w-0 flex-1">
      <Dialog.Title>{title}</Dialog.Title>
      <Dialog.Description className="sr-only">{title}</Dialog.Description>
    </Dialog.Header>
    {tag && <Badge variant="muted">{tag}</Badge>}
  </div>
);

export const MindDialogFooter = ({
  busy,
  ready,
  readOnly = false,
  onClose,
}: {
  busy: boolean;
  ready: boolean;
  readOnly?: boolean;
  onClose: () => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'mind' });

  return (
    <div className="-mx-6 -mb-6 rounded-b-lg border-t bg-muted/40 px-6 py-3">
      <Dialog.Footer>
        <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
          {readOnly ? t('close', 'Close') : t('cancel', 'Cancel')}
        </Button>
        {!readOnly && (
          <Button type="submit" disabled={busy || !ready}>
            {busy && <Spinner size="sm" />}
            {t('save', 'Save')}
          </Button>
        )}
      </Dialog.Footer>
    </div>
  );
};
