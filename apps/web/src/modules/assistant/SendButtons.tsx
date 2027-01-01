import { IconArrowUp, IconPlayerStopFilled } from '@tabler/icons-react';
import { Button, IconTip } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import type { WhenBusy } from './waitingMessages';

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
        onClick={onStop}
      >
        <IconPlayerStopFilled className="icon-pop size-3.5" />
      </Button>
    </IconTip>
  );
};

/** What a message typed while it works does: joins the work now, or waits for its end. */
const WhileBusy = ({ onSend }: { onSend: (when: WhenBusy) => void }) => {
  const { t } = useTranslation('assistant');

  return (
    <>
      <IconTip
        label={t('composer.queue-hint', 'It answers this after the work it does now')}
        hotkey="Alt Enter"
      >
        <Button type="button" size="sm" variant="ghost" onClick={() => onSend('followUp')}>
          {t('composer.queue', 'Queue')}
        </Button>
      </IconTip>
      <IconTip
        label={t('composer.steer-hint', 'It reads this after its current step')}
        hotkey="Enter"
      >
        <Button type="submit" size="sm">
          {t('composer.steer', 'Steer now')}
        </Button>
      </IconTip>
    </>
  );
};

/** The end of the message box: send, or while a reply is being written, stop it or add to it. */
export const SendButtons = ({
  busy,
  ready,
  onSend,
  onStop,
}: {
  busy: boolean;
  /** The box holds a message that may go now. */
  ready: boolean;
  onSend: (when: WhenBusy) => void;
  onStop: () => void;
}) => {
  const { t } = useTranslation('assistant');

  if (busy)
    return (
      <div className="flex shrink-0 items-center gap-1">
        {ready && <WhileBusy onSend={onSend} />}
        <StopButton onStop={onStop} />
      </div>
    );

  return (
    <IconTip label={t('composer.send', 'Send')} hotkey="Enter">
      <Button
        type="submit"
        size="round"
        className="shrink-0"
        aria-label={t('composer.send', 'Send')}
        disabled={!ready}
      >
        <IconArrowUp className="size-4.5" stroke={2.2} />
      </Button>
    </IconTip>
  );
};
