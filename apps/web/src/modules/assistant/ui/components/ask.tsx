import { AskApi } from '@erxes/assistant-catalog';
import { createComponentImplementation } from '@erxes/assistant-catalog/react';
import { IconCircleCheck } from '@tabler/icons-react';
import { Button, cn, Collapsible } from 'erxes-ui';
import { createContext, use, useEffect, useId, useRef, useState } from 'react';
import { useUiHost } from '../host';
import { textOf } from './values';

type Submit = (label: string) => void;

interface AskSlot {
  oneTap: boolean;
  submit: Submit;
  setSubmit: (submit: Submit | null) => void;
  addInput: (id: string, single: boolean) => () => void;
}

const AskContext = createContext<AskSlot | null>(null);

const FooterContext = createContext<'action' | 'skip' | null>(null);

export const useAskFooter = () => use(FooterContext);

export const useAskSubmit = (submit: Submit) => {
  const ask = use(AskContext);
  const primary = use(FooterContext) === 'action';

  useEffect(() => {
    if (!ask || !primary) return;

    ask.setSubmit(submit);

    return () => ask.setSubmit(null);
  });
};

export const useAskInput = (single: boolean) => {
  const ask = use(AskContext);
  const id = useId();
  const addInput = ask?.addInput;

  useEffect(() => addInput?.(id, single), [addInput, id, single]);

  return { oneTap: ask?.oneTap ?? false, submit: ask?.submit };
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
  const [inputs, setInputs] = useState<ReadonlyMap<string, boolean>>(() => new Map());
  const submit = useRef<Submit | null>(null);
  const [only, ...rest] = [...inputs.values()];

  const [slot] = useState(() => ({
    submit: (label: string) => submit.current?.(label),
    setSubmit: (next: Submit | null) => {
      submit.current = next;
    },
    addInput: (id: string, single: boolean) => {
      setInputs((current) => new Map(current).set(id, single));

      return () =>
        setInputs((current) => {
          const next = new Map(current);

          next.delete(id);

          return next;
        });
    },
  }));

  return { ...slot, oneTap: live && only === true && rest.length === 0 };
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

export const Ask = createComponentImplementation(AskApi, ({ props, buildChild }) => {
  const host = useUiHost();
  const slot = useAskSlot(host.live);
  const title = textOf(props.title);

  const body = <AskContext value={slot}>{buildChild(props.child)}</AskContext>;

  if (!host.live && !host.working) return <Answered title={title} body={body} />;

  return (
    <section
      aria-label={title}
      className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-background shadow-xs"
    >
      <header className="flex flex-col gap-2 px-4 pt-4 pb-3">
        {props.step !== undefined && props.steps !== undefined && (
          <Steps step={Math.min(props.step, props.steps)} steps={props.steps} />
        )}
        <h3 className="text-base leading-snug font-semibold text-balance">{title}</h3>
      </header>
      <div className="@container px-4 pb-4">{body}</div>
      <footer
        className={cn(
          'flex items-center gap-2 border-t bg-muted/40 px-4 py-2.5',
          slot.oneTap && !props.skip && 'hidden',
        )}
      >
        <AskContext value={slot}>
          {props.skip && <FooterContext value="skip">{buildChild(props.skip)}</FooterContext>}
          <div className={cn('ml-auto', slot.oneTap && 'hidden')}>
            <FooterContext value="action">{buildChild(props.action)}</FooterContext>
          </div>
        </AskContext>
      </footer>
    </section>
  );
});
