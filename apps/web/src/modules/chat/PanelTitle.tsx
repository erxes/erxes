import { IconChevronLeft, IconX } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { HeaderAction } from './ChannelHeader';

/** The way out of a panel that lies over the conversation: back to it. */
export const PanelBack = ({ onClose }: { onClose: () => void }) => {
  const { t } = useTranslation('chat');

  return (
    <div className="contents @5xl/record-panel:hidden">
      <HeaderAction label={t('back-to-conversation', 'Back to the conversation')} onClick={onClose}>
        <IconChevronLeft />
      </HeaderAction>
    </div>
  );
};

/** The way out of a panel beside the conversation. */
export const PanelClose = ({ onClose }: { onClose: () => void }) => {
  const { t } = useTranslation('chat');

  return (
    <div className="hidden @5xl/record-panel:contents">
      <HeaderAction label={t('close', 'Close')} onClick={onClose}>
        <IconX />
      </HeaderAction>
    </div>
  );
};

/** A thread's or details' header: a title, what it belongs to, and the way out. */
export const PanelTitle = ({
  title,
  subtitle,
  onClose,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
}) => (
  <div className="flex h-12 shrink-0 items-center gap-2 border-b px-2">
    <PanelBack onClose={onClose} />
    <div className="flex min-w-0 flex-1 items-baseline gap-2 px-2">
      <h2 className="text-sm font-semibold text-foreground">{title}</h2>
      {subtitle && <span className="truncate text-xs text-muted-foreground">{subtitle}</span>}
    </div>
    <PanelClose onClose={onClose} />
  </div>
);
