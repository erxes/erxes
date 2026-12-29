import { AskApi } from '@erxes/assistant-catalog';
import { createComponentImplementation } from '@erxes/assistant-catalog/react';
import { IconChevronDown, IconCircleCheck } from '@tabler/icons-react';
import { cn } from 'erxes-ui';
import { createContext, use, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useUiHost } from '../host';
import { textOf } from './values';

type Submit = (label: string) => void;

interface AskInput {
  single: boolean;
  invalid: boolean;
}

interface AskSlot {
  oneTap: boolean;
  blocked: boolean;
  tried: boolean;
  reveal: () => void;
  submit: Submit;
  setSubmit: (submit: Submit | null) => void;
  addInput: (id: string, input: AskInput) => () => void;
}

const AskContext = createContext<AskSlot | null>(null);

const FooterContext = createContext<'action' | 'skip' | null>(null);

export const useAskFooter = () => use(FooterContext);

export const useInAsk = () => use(AskContext) !== null;

export const useAskSubmit = (submit: Submit) => {
  const ask = use(AskContext);
  const primary = use(FooterContext) === 'action';

  useEffect(() => {
    if (!ask || !primary) return;

    ask.setSubmit(submit);

    return () => ask.setSubmit(null);
  });
};

export const useAskInput = (single: boolean, invalid = false) => {
  const ask = use(AskContext);
  const id = useId();
  const addInput = ask?.addInput;

  useEffect(() => addInput?.(id, { single, invalid }), [addInput, id, single, invalid]);

  return { oneTap: ask?.oneTap ?? false, submit: ask?.submit, tried: ask?.tried ?? false };
};

export const useAskGate = () => {
  const ask = use(AskContext);

  return { blocked: ask?.blocked ?? false, reveal: ask?.reveal };
};

const Steps = ({ step, steps }: { step: number; steps: number }) => (
  <div className="flex items-center gap-2" aria-label={`${step} / ${steps}`}>
    <span className="rounded-full border border-(--a2-border-strong) bg-(--a2-accent-soft) px-2.5 py-0.5 font-mono text-3xs font-semibold text-(--a2-accent-ink) tabular-nums">
      {step} / {steps}
    </span>
    <div className="flex items-center gap-1">
      {Array.from({ length: steps }, (_, at) => (
        <span
          key={at}
          data-on={at < step || undefined}
          className="h-1.5 w-6 rounded-full bg-(--a2-border-strong) transition-colors data-on:bg-(--a2-accent)"
        />
      ))}
    </div>
  </div>
);

const useAskSlot = (live: boolean): AskSlot => {
  const [inputs, setInputs] = useState<ReadonlyMap<string, AskInput>>(() => new Map());
  const [tried, setTried] = useState(false);
  const submit = useRef<Submit | null>(null);
  const all = [...inputs.values()];
  const [only, ...rest] = all;

  const [slot] = useState(() => ({
    submit: (label: string) => submit.current?.(label),
    setSubmit: (next: Submit | null) => {
      submit.current = next;
    },
    reveal: () => setTried(true),
    addInput: (id: string, input: AskInput) => {
      setInputs((current) => new Map(current).set(id, input));

      return () =>
        setInputs((current) => {
          const next = new Map(current);

          next.delete(id);

          return next;
        });
    },
  }));

  return {
    ...slot,
    tried,
    blocked: all.some((input) => input.invalid),
    oneTap: live && only?.single === true && rest.length === 0,
  };
};

const Answered = ({ title, body }: { title: string; body: React.ReactNode }) => {
  const [open, setOpen] = useState(false);

  return (
    <div className={cn('a2-card overflow-hidden', !open && 'rounded-full!')}>
      <button
        type="button"
        aria-expanded={open}
        className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm font-medium text-(--a2-ink) transition-colors hover:bg-(--a2-surface-hover)"
        onClick={() => setOpen((current) => !current)}
      >
        <span className="grid size-6 shrink-0 place-items-center rounded-full border border-(--a2-good-border) bg-(--a2-good-soft) text-(--a2-good-ink)">
          <IconCircleCheck aria-hidden className="size-3.5" stroke={2.2} />
        </span>
        <span className="min-w-0 flex-1 truncate">{title}</span>
        <IconChevronDown
          aria-hidden
          className={cn(
            'size-4 shrink-0 text-(--a2-ink-muted) transition-transform',
            open && 'rotate-180',
          )}
        />
      </button>
      {open && <div className="@container border-t border-(--a2-border) px-4 py-3">{body}</div>}
    </div>
  );
};

const StageStep = ({ step, steps }: { step: number; steps: number }) => {
  const { t } = useTranslation('assistant');

  return (
    <p className="text-sm font-semibold text-(--a2-accent-ink) tabular-nums">
      {t('ui.step-of', 'Step {{step}} of {{steps}}', { step, steps })}
    </p>
  );
};

const Footer = ({
  slot,
  skip,
  action,
  className,
}: {
  slot: AskSlot;
  skip: React.ReactNode;
  action: React.ReactNode;
  className: string;
}) => {
  const { t } = useTranslation('assistant');

  return (
    <footer className={cn('flex items-center gap-2', slot.oneTap && !skip && 'hidden', className)}>
      <AskContext value={slot}>
        {slot.oneTap && skip && (
          <span className="text-xs text-(--a2-ink-subtle)">
            {t('ui.pick-to-continue', 'Select an option to continue')}
          </span>
        )}
        <div className={cn('flex items-center gap-2', slot.oneTap ? 'ml-auto' : 'w-full')}>
          {skip && <FooterContext value="skip">{skip}</FooterContext>}
          <div className={cn('ml-auto', slot.oneTap && 'hidden')}>
            <FooterContext value="action">{action}</FooterContext>
          </div>
        </div>
      </AskContext>
    </footer>
  );
};

const OnStage = ({
  title,
  place,
  body,
  footer,
}: {
  title: string;
  place: { step: number; steps: number } | null;
  body: React.ReactNode;
  footer: React.ReactNode;
}) => (
  <section aria-label={title} className="flex w-full min-w-0 flex-col gap-8">
    <header className="flex flex-col gap-3">
      {place && <StageStep {...place} />}
      <h2 className="text-2xl leading-tight font-semibold tracking-tight text-balance text-(--a2-ink)">
        {title}
      </h2>
    </header>
    <div className="@container">{body}</div>
    {footer}
  </section>
);

export const Ask = createComponentImplementation(AskApi, ({ props, buildChild }) => {
  const host = useUiHost();
  const slot = useAskSlot(host.live);
  const title = textOf(props.title);

  const body = <AskContext value={slot}>{buildChild(props.child)}</AskContext>;
  const skip = props.skip ? buildChild(props.skip) : null;
  const action = buildChild(props.action);

  const place =
    props.step !== undefined && props.steps !== undefined
      ? { step: Math.min(props.step, props.steps), steps: props.steps }
      : null;

  if (host.stage) {
    return (
      <OnStage
        title={title}
        place={place}
        body={body}
        footer={<Footer slot={slot} skip={skip} action={action} className="gap-3" />}
      />
    );
  }

  if (!host.live && !host.working) return <Answered title={title} body={body} />;

  return (
    <section aria-label={title} className="a2-ask-card flex min-w-0 flex-col overflow-hidden">
      <header className="flex flex-col gap-2.5 px-5 pt-5 pb-3.5">
        {place && <Steps {...place} />}
        <p className="text-base leading-snug font-semibold tracking-tight text-balance text-(--a2-ink)">
          {title}
        </p>
      </header>
      <div className="@container px-5 pb-4">{body}</div>
      <Footer
        slot={slot}
        skip={skip}
        action={action}
        className="border-t border-(--a2-border) bg-(--a2-surface-sunk) px-5 py-3"
      />
    </section>
  );
});
