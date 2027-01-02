import { IconArrowUp, IconCornerUpRight, IconPlayerStopFilled } from '@tabler/icons-react';
import { Button, IconTip } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { type WhenBusy, whenOf } from './waitingMessages';

const StopButton = ({ onStop }: { onStop: () => void }) => {
  const { t } = useTranslation('assistant');

  return (
    <IconTip label={t('composer.stop', 'Stop')} hotkey="Esc">
      <Button
        type="button"
        size="round"
        className="shrink-0"
        variant="secondary"
        aria-label={t('composer.stop', 'Stop')}
        onClick={(event) => {
          // A double click on Send ends on this button, which took its place.
          if (event.detail < 2) onStop();
        }}
      >
        <IconPlayerStopFilled className="icon-pop size-3.5" />
      </Button>
    </IconTip>
  );
};

/**
 * The end of the message box. It stops a reply being written while the box is empty, and sends what
 * is typed: the reply reads it after its current step, or with Ctrl or ⌘ once its work is done.
 */
export const SendButton = ({
  busy,
  draft,
  onStop,
}: {
  busy: boolean;
  /** What the box holds, and whether it may go now. */
  draft: { empty: boolean; ready: boolean; send: (when: WhenBusy) => void };
  onStop: () => void;
}) => {
  const { t } = useTranslation('assistant');
  const send = t('composer.send', 'Send');

  if (busy && draft.empty) return <StopButton onStop={onStop} />;

  return (
    <IconTip
      label={busy ? t('composer.send-busy', 'Steer the reply, or Ctrl Enter to queue') : send}
      hotkey={busy ? undefined : 'Enter'}
    >
      <Button
        type="submit"
        size="round"
        className="shrink-0"
        aria-label={send}
        disabled={!draft.ready}
        onClick={(event) => {
          event.preventDefault();

          // A double click on Stop ends on this button, over the words Stop gave back.
          if (event.detail < 2) draft.send(whenOf(event));
        }}
      >
        {busy ? (
          <IconCornerUpRight className="icon-pop size-4.5" stroke={2.2} />
        ) : (
          <IconArrowUp className="size-4.5" stroke={2.2} />
        )}
      </Button>
    </IconTip>
  );
};
