import { AskApi } from '@erxes/assistant-catalog';
import { createComponentImplementation } from '@erxes/assistant-catalog/react';
import { IconCircleCheck } from '@tabler/icons-react';
import { Button, cn, Collapsible } from 'erxes-ui';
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
  /** A field fails its checks, so the action shows the problems instead of sending. */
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

/** For the form's action: whether a field still fails, and how to show the member which. */
export const useAskGate = () => {
  const ask = use(AskContext);

  return { blocked: ask?.blocked ?? false, reveal: ask?.reveal };
};

const Steps = ({ step, steps }: { step: number; steps: number }) => (
  <div className="flex items-center gap-1" aria-label={`${step} / ${steps}`}>
    {Array.from({ length: steps }, (_, at) => (
      <span
        key={at}
        data-on={at < step || undefined}
        className="h-1 w-5 rounded-full bg-border data-on:bg-primary"
      />
    ))}
    <span className="ml-1.5 text-xs text-muted-foreground tabular-nums">
      {step} / {steps}
    </span>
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

const Answered = ({ title, body }: { title: string; body: React.ReactNode }) => (
  <div className="rounded-xl border bg-background p-1">
    <Collapsible>
      <Collapsible.Trigger
        render={<Button variant="ghost" size="sm" className="w-full justify-start" />}
      >
        <IconCircleCheck aria-hidden className="size-4 shrink-0 text-success" />
        <span className="min-w-0 flex-1 truncate text-left">{title}</span>
        <Collapsible.TriggerIcon className="size-2.5 shrink-0" />
      </Collapsible.Trigger>
      <Collapsible.Panel>
        <div className="@container px-2 pt-1 pb-2">{body}</div>
      </Collapsible.Panel>
    </Collapsible>
  </div>
);

const StageStep = ({ step, steps }: { step: number; steps: number }) => {
  const { t } = useTranslation('assistant');

  return (
    <p className="text-sm font-medium text-primary-text tabular-nums">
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
}) => (
  <footer className={cn('flex items-center gap-2', slot.oneTap && !skip && 'hidden', className)}>
    <AskContext value={slot}>
      {skip && <FooterContext value="skip">{skip}</FooterContext>}
      <div className={cn('ml-auto', slot.oneTap && 'hidden')}>
        <FooterContext value="action">{action}</FooterContext>
      </div>
    </AskContext>
  </footer>
);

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
      <h2 className="text-2xl leading-tight font-semibold tracking-tight text-balance">{title}</h2>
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
    <section
      aria-label={title}
      className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-background shadow-xs"
    >
      <header className="flex flex-col gap-2 px-4 pt-4 pb-3">
        {place && <Steps {...place} />}
        <h3 className="text-base leading-snug font-semibold text-balance">{title}</h3>
      </header>
      <div className="@container px-4 pb-4">{body}</div>
      <Footer
        slot={slot}
        skip={skip}
        action={action}
        className="border-t bg-muted/40 px-4 py-2.5"
      />
    </section>
  );
});
