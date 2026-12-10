import { type PopoverContentProps, type ProviderProps, Tour } from '@reactour/tour';
import { useMediaQuery } from 'erxes-ui';
import { type CSSProperties, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { TargetRings } from './FillRings';
import { isPath, isPressable, targetName, type TourStep } from './pageMap';
import { type Box, useBoxes } from './targetBoxes';
import { TourCard, type TourState } from './TourCard';
import { CARD_GAP, CARD_WIDTH, placeCard, type Placement } from './tourPlacement';
import {
  useCardSize,
  useClickToAdvance,
  useStepTarget,
  useTourFocus,
  useTourKeys,
  useTuckedPanel,
} from './useTour';

export interface TourRun {
  key: string;
  rowKey: string;
  steps: TourStep[];
}

type Drawn = Record<string, string | number>;

const SPOT = 4;

const StepContent = ({ steps, currentStep }: PopoverContentProps) => {
  const content = steps[currentStep]?.content;

  return typeof content === 'function' ? null : content;
};

const viewport = () => ({ width: window.innerWidth, height: window.innerHeight });

const sheetPlace = (box: Box | undefined): CSSProperties => {
  const atTop = box !== undefined && box.top + box.height / 2 > window.innerHeight / 2;

  return {
    left: 12,
    right: 12,
    top: atTop ? 'max(12px, env(safe-area-inset-top))' : 'auto',
    bottom: atTop ? 'auto' : 'max(12px, env(safe-area-inset-bottom))',
  };
};

const cardPlace = (placement: Placement | null): CSSProperties => ({
  width: CARD_WIDTH,
  transform: placement
    ? `translate(${placement.x}px, ${placement.y}px)`
    : 'translate(calc(50vw - 50%), calc(50vh - 50%))',
});

const spotlight = ({ top, left, width, height }: Box) => ({
  x: left - SPOT,
  y: top - SPOT,
  width: width + SPOT * 2,
  height: height + SPOT * 2,
});

const holeOf = (box: Box) => {
  const { x, y, width, height } = spotlight(box);
  const right = x + width;
  const bottom = y + height;

  return `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${x}px ${y}px, ${right}px ${y}px, ${right}px ${bottom}px, ${x}px ${bottom}px, ${x}px ${y}px)`;
};

const stylesOf = (box: Box | undefined, place: CSSProperties): ProviderProps['styles'] => ({
  popover: (base: CSSProperties) => ({
    ...base,
    padding: 0,
    background: 'transparent',
    boxShadow: 'none',
    maxWidth: 'none',
    transform: 'none',
    zIndex: 62,
    ...place,
  }),
  maskArea: (base: Drawn) =>
    box ? { ...base, ...spotlight(box), rx: 6 } : { ...base, display: 'none' },
  clickArea: (base: Drawn) => ({ ...base, clipPath: box ? holeOf(box) : 'none' }),
});

const stateOf = (
  step: TourStep,
  total: number,
  { element, missing }: { element: Element | null; missing: boolean },
): TourState => {
  if (!element) return missing ? 'missing' : 'waiting';

  return step.advance === 'click' && (total > 1 || isPressable(element)) ? 'click' : 'next';
};

const useSpot = (step: TourStep, element: Element | null) => {
  const targets = useMemo(
    () => (element ? [{ name: targetName(step), element }] : []),
    [step, element],
  );

  const [box] = useBoxes(targets);

  return element ? box : undefined;
};

interface StageProps {
  step: TourStep;
  index: number;
  total: number;
  go: (index: number, travel?: boolean) => void;
  end: (finished: boolean) => void;
}

const TourStage = ({ step, index, total, go, end }: StageProps) => {
  const target = useStepTarget(step);
  const { element } = target;
  const state = stateOf(step, total, target);
  const box = useSpot(step, element);
  const wide = useMediaQuery('(min-width: 640px)');
  const still = useMediaQuery('(prefers-reduced-motion: reduce)');
  const { card, size } = useCardSize({ width: CARD_WIDTH, height: 140 });
  const button = useRef<HTMLButtonElement>(null);

  const next = () => go(index + 1);
  const back = index > 0 ? () => go(index - 1) : undefined;
  const leave = () => end(total === 1);

  useClickToAdvance(element, step.advance === 'click', (pressed) =>
    go(index + 1, pressed.closest('a[href]') === null),
  );
  useTourKeys({ next: state === 'next' ? next : undefined, back, end: leave });
  useTuckedPanel(element, box);
  useTourFocus(element, step, button);

  const placement = wide && box ? placeCard(box, size, viewport()) : null;

  const content = (
    <TourCard
      step={step}
      index={index}
      total={total}
      state={state}
      arrow={placement?.arrow ?? null}
      card={card}
      button={button}
      next={next}
      back={back}
      end={leave}
    />
  );

  return createPortal(
    <>
      {box && (
        <TargetRings
          boxes={[box]}
          pulse={state === 'click'}
          badge={total > 1 ? index + 1 : undefined}
        />
      )}
      <Tour
        steps={[{ selector: element ?? '[data-tour-waiting]', content }]}
        isOpen
        setIsOpen={leave}
        currentStep={0}
        setCurrentStep={() => undefined}
        disabledActions={false}
        setDisabledActions={() => undefined}
        onClickMask={() => total === 1 && leave()}
        ContentComponent={StepContent}
        styles={stylesOf(box, wide ? cardPlace(placement) : sheetPlace(box))}
        maskClassName="!z-60 !opacity-55 dark:!opacity-75"
        padding={{ mask: SPOT, popover: CARD_GAP }}
        disableKeyboardNavigation
        disableFocusLock
        scrollSmooth={!still}
      />
    </>,
    document.body,
  );
};

/** A step-by-step tour the assistant asked for, across pages, drawn with reactour. */
export const GuidedTour = ({
  run,
  onEnd,
}: {
  run: TourRun;
  onEnd: (finished: boolean) => void;
}) => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [index, setIndex] = useState(0);
  const step = run.steps[index];

  const go = (next: number, travel = true) => {
    const target = run.steps[next];

    if (!target) return onEnd(true);

    setIndex(next);

    if (travel && !isPath(target.path, pathname)) void navigate(target.path);
  };

  return step ? (
    <TourStage step={step} index={index} total={run.steps.length} go={go} end={onEnd} />
  ) : null;
};
