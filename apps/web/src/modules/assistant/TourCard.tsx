import { IconCheck, IconCornerDownLeft, IconPointer, IconX } from '@tabler/icons-react';
import { Button, cn } from 'erxes-ui';
import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { AssistantAvatar } from './AssistantAvatar';
import { targetName, TOUR_CARD_ID, type TourStep } from './pageMap';
import type { Arrow, Side } from './tourPlacement';

export type TourState = 'next' | 'click' | 'waiting' | 'missing';

export interface TourCardProps {
  step: TourStep;
  index: number;
  total: number;
  state: TourState;
  arrow: Arrow | null;
  card: RefObject<HTMLElement | null>;
  button: RefObject<HTMLButtonElement | null>;
  next: () => void;
  back: (() => void) | undefined;
  end: () => void;
}

const ARROWS: Record<Side, string> = {
  bottom: '-top-1.5 left-(--arrow) -translate-x-1/2',
  top: '-bottom-1.5 left-(--arrow) -translate-x-1/2',
  right: '-left-1.5 top-(--arrow) -translate-y-1/2',
  left: '-right-1.5 top-(--arrow) -translate-y-1/2',
};

const CardArrow = ({ side, offset }: Arrow) => (
  <span
    aria-hidden
    style={{ '--arrow': `${offset}px` }}
    className={cn('absolute size-3.5 rotate-45 rounded-sm bg-foreground', ARROWS[side])}
  />
);

const Progress = ({ index, total }: { index: number; total: number }) => {
  const { t } = useTranslation('assistant');

  return (
    <div className="flex min-w-0 flex-1 items-center gap-1">
      <span className="sr-only">
        {t('tour.progress', 'Step {{index}} of {{total}}', { index: index + 1, total })}
      </span>
      {Array.from({ length: total }, (_, at) => at).map((at) => (
        <span
          key={at}
          aria-hidden
          className={cn(
            'h-1 flex-1 rounded-full transition-colors',
            at <= index ? 'bg-foreground' : 'bg-border',
          )}
        />
      ))}
    </div>
  );
};

const Header = ({
  index,
  total,
  thinking,
  end,
}: Pick<TourCardProps, 'index' | 'total' | 'end'> & { thinking: boolean }) => {
  const { t } = useTranslation('assistant');

  return (
    <div className="-mx-1 flex items-center gap-2.5">
      <AssistantAvatar size={28} state={thinking ? 'thinking' : 'idle'} />
      {total > 1 ? <Progress index={index} total={total} /> : <span className="flex-1" />}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        tone="muted"
        aria-label={t('tour.close', 'End tour')}
        className="shrink-0"
        onClick={end}
      >
        <IconX />
      </Button>
    </div>
  );
};

const ClickIt = () => {
  const { t } = useTranslation('assistant');

  return (
    <span className="flex h-7 items-center gap-1.5 rounded-full bg-primary pr-3 pl-2.5 text-sm font-semibold text-primary-foreground">
      <IconPointer aria-hidden className="size-4 pointer-tap motion-reduce:animate-none" />
      {t('tour.click-it', 'Click it')}
    </span>
  );
};

const NextButton = ({
  index,
  total,
  button,
  next,
}: Pick<TourCardProps, 'index' | 'total' | 'button' | 'next'>) => {
  const { t } = useTranslation('assistant');

  if (total === 1) {
    return (
      <Button ref={button} type="button" onClick={next}>
        {t('tour.got-it', 'Got it')}
      </Button>
    );
  }

  return index === total - 1 ? (
    <Button ref={button} type="button" onClick={next}>
      <IconCheck aria-hidden />
      {t('tour.done', 'Done')}
    </Button>
  ) : (
    <Button ref={button} type="button" onClick={next}>
      {t('tour.next', 'Next')}
      <IconCornerDownLeft aria-hidden className="opacity-70 max-sm:hidden" />
    </Button>
  );
};

const Action = ({ state, ...props }: TourCardProps) => {
  const { t } = useTranslation('assistant');

  switch (state) {
    case 'next':
      return <NextButton {...props} />;
    case 'click':
      return <ClickIt />;
    case 'waiting':
      return (
        <span className="text-sm text-muted-foreground">{t('tour.waiting', 'Finding it…')}</span>
      );
    case 'missing':
      return (
        <Button type="button" onClick={props.end}>
          {t('tour.end', 'End')}
        </Button>
      );
  }
};

export const TourCard = (props: TourCardProps) => {
  const { step, index, total, state, arrow, card, back, end } = props;
  const { t } = useTranslation('assistant');

  const note =
    state === 'missing'
      ? t('tour.missing', '{{name}} isn’t on this page', { name: targetName(step) })
      : step.note;

  return (
    <section
      ref={card}
      id={TOUR_CARD_ID}
      aria-label={t('tour.label', 'Guide')}
      className="relative w-full rounded-xl bg-foreground text-background shadow-2xl"
    >
      {arrow && <CardArrow {...arrow} />}
      <div className="on-ink relative flex flex-col gap-3 p-4 text-foreground">
        <Header index={index} total={total} thinking={state === 'waiting'} end={end} />
        <div aria-live="polite" className="flex flex-col gap-1">
          <p className="text-base font-semibold">{step.title}</p>
          {note && <p className="text-sm text-muted-foreground">{note}</p>}
        </div>
        <div className="flex min-h-7 items-center justify-between gap-2">
          {back ? (
            <Button type="button" variant="ghost" tone="muted" className="-ml-2" onClick={back}>
              <span aria-hidden>‹</span>
              {t('tour.back', 'Back')}
            </Button>
          ) : (
            <span />
          )}
          <Action {...props} />
        </div>
      </div>
    </section>
  );
};
