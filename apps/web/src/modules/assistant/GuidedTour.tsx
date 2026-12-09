import { type PopoverContentProps, type ProviderProps, Tour } from '@reactour/tour';
import { IconPointer, IconX } from '@tabler/icons-react';
import { Button, IconTip, useToast } from 'erxes-ui';
import {
  type CSSProperties,
  type SetStateAction,
  useEffect,
  useEffectEvent,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { TargetRings } from './FillRings';
import { isPath, targetName, targetOf, type TourStep } from './pageMap';

export interface TourRun {
  key: string;
  steps: TourStep[];
}

const WAIT_MS = 5000;

const POLL_MS = 200;

interface StepControl {
  step: TourStep;
  index: number;
  total: number;
  next: () => void;
  back: () => void;
  end: () => void;
}

const StepCard = ({ step, index, total, next, back, end }: StepControl) => {
  const { t } = useTranslation('assistant');
  const last = index === total - 1;
  const closeLabel = t('tour.close', 'End tour');

  return (
    <div className="w-80 rounded-lg border bg-popover p-3 text-popover-foreground shadow-lg">
      <div className="flex items-start justify-between gap-2">
        <p className="pt-1 text-sm font-medium">{step.title}</p>
        <IconTip label={closeLabel}>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            tone="muted"
            aria-label={closeLabel}
            onClick={end}
          >
            <IconX className="size-4" />
          </Button>
        </IconTip>
      </div>
      {step.note && <p className="text-sm text-muted-foreground">{step.note}</p>}
      {(total > 1 || step.advance === 'next') && (
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground tabular-nums">
            {total > 1 ? `${index + 1} / ${total}` : ''}
          </span>
          <div className="flex items-center gap-1.5">
            {index > 0 && (
              <Button type="button" variant="ghost" size="sm" onClick={back}>
                {t('tour.back', 'Back')}
              </Button>
            )}
            {step.advance === 'next' ? (
              <Button type="button" size="sm" onClick={next}>
                {last ? t('tour.done', 'Done') : t('tour.next', 'Next')}
              </Button>
            ) : (
              <IconPointer
                aria-label={t('tour.press', 'Press it to go on')}
                className="size-4 animate-pulse text-primary"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};

const StepContent = ({ steps, currentStep }: PopoverContentProps) => {
  const content = steps[currentStep]?.content;

  return typeof content === 'function' ? null : content;
};

const STYLES: ProviderProps['styles'] = {
  popover: (base: CSSProperties) => ({
    ...base,
    padding: 0,
    background: 'transparent',
    boxShadow: 'none',
    maxWidth: 'none',
    zIndex: 61,
  }),
};

/** Waits for the step's target on its page; ends the tour when it does not come. */
const useStepTarget = (step: TourStep | undefined, onMissing: (name: string) => void) => {
  const { pathname } = useLocation();
  const [element, setElement] = useState<Element | null>(null);
  const missing = useEffectEvent(onMissing);

  useEffect(() => {
    if (!step || !isPath(step.path, pathname)) return undefined;

    const started = Date.now();

    const timer = window.setInterval(() => {
      const found = targetOf(step) ?? null;

      setElement((current) => (current === found ? current : found));

      if (!found && Date.now() - started > WAIT_MS) {
        window.clearInterval(timer);
        missing(targetName(step));
      }
    }, POLL_MS);

    return () => window.clearInterval(timer);
  }, [step, pathname]);

  return step && isPath(step.path, pathname) ? element : null;
};

/** Moves on when the member presses the target of a step that waits for it. */
const useClickToAdvance = (element: Element | null, waits: boolean, onPress: () => void) => {
  const press = useEffectEvent(onPress);

  useEffect(() => {
    if (!element || !waits) return undefined;

    const pressed = () => press();

    element.addEventListener('click', pressed);

    return () => element.removeEventListener('click', pressed);
  }, [element, waits]);
};

const StepRing = ({ name, element }: { name: string; element: Element }) => {
  const [targets, setTargets] = useState(() => [{ name, element }]);

  if (targets[0]?.element !== element) setTargets([{ name, element }]);

  return <TargetRings targets={targets} />;
};

/** A step-by-step tour the assistant asked for, across pages, drawn with reactour. */
export const GuidedTour = ({ run, onEnd }: { run: TourRun; onEnd: () => void }) => {
  const { t } = useTranslation('assistant');
  const { toast } = useToast();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [index, setIndex] = useState(0);
  const step = run.steps[index];

  const go = (next: number) => {
    const target = run.steps[next];

    if (!target) return onEnd();

    setIndex(next);

    if (!isPath(target.path, pathname)) void navigate(target.path);
  };

  const element = useStepTarget(step, (name) => {
    toast({
      variant: 'destructive',
      title: t('page-action.missing', 'Not on this page: {{names}}', { names: name }),
    });
    onEnd();
  });

  useClickToAdvance(element, step?.advance === 'click', () => go(index + 1));

  if (!step || !element) return null;

  const setIsOpen = (open: SetStateAction<boolean>) => {
    if (!(typeof open === 'function' ? open(true) : open)) onEnd();
  };

  const card = (
    <StepCard
      step={step}
      index={index}
      total={run.steps.length}
      next={() => go(index + 1)}
      back={() => go(index - 1)}
      end={onEnd}
    />
  );

  return (
    <>
      <StepRing name={targetName(step)} element={element} />
      <Tour
        steps={[{ selector: element, content: card }]}
        isOpen
        setIsOpen={setIsOpen}
        currentStep={0}
        setCurrentStep={() => undefined}
        disabledActions={false}
        setDisabledActions={() => undefined}
        ContentComponent={StepContent}
        styles={STYLES}
        maskClassName="!z-60 !opacity-30"
        padding={{ mask: 6, popover: 12 }}
        disableKeyboardNavigation={['left', 'right']}
        disableFocusLock
        scrollSmooth
      />
    </>
  );
};
