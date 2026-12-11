import { useToast } from 'erxes-ui';
import { useEffect, useEffectEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { FillRings } from './FillRings';
import { GuidedTour, type TourRun } from './GuidedTour';
import {
  dropRunningStatus,
  requestPageAction,
  setPageActionStatus,
  takePageAction,
  usePendingPageAction,
} from './pageActionQueue';
import { canFill, fillPage, isOnPath, stepsOf, type Target } from './pageMap';

const WAIT_MS = 5000;

const POLL_MS = 150;

interface Filled {
  key: string;
  targets: Target[];
}

/** Fills the form a pending fill names once its fields are on the page. */
const usePendingFill = (onFilled: (filled: Filled) => void) => {
  const { t } = useTranslation('assistant');
  const { toast } = useToast();
  const { pathname } = useLocation();
  const pending = usePendingPageAction();
  const filled = useEffectEvent(onFilled);

  const report = useEffectEvent((missing: string[]) =>
    toast({
      variant: 'destructive',
      title: t('page-action.missing', 'Not on this page: {{names}}', { names: missing.join(', ') }),
    }),
  );

  useEffect(() => {
    if (pending?.action.kind !== 'fill' || !isOnPath(pending.action, pathname)) return undefined;

    const { key, rowKey, action } = pending;
    const values = action.values ?? {};
    const started = Date.now();

    const timer = window.setInterval(() => {
      if (!canFill(values) && Date.now() - started < WAIT_MS) return;

      window.clearInterval(timer);
      requestPageAction(null);

      const { targets, missing } = fillPage(values);

      if (missing.length) report(missing);

      targets[0]?.element.scrollIntoView({ block: 'center', behavior: 'smooth' });

      setPageActionStatus(rowKey, targets.length && !missing.length ? 'done' : 'idle');

      if (targets.length) filled({ key, targets });
    }, POLL_MS);

    return () => window.clearInterval(timer);
  }, [pending, pathname]);
};

/** A pending point or tour, once the member is on its first page. */
const usePendingTour = () => {
  const { pathname } = useLocation();
  const pending = usePendingPageAction();
  const kind = pending?.action.kind;

  return pending && (kind === 'point' || kind === 'tour') && isOnPath(pending.action, pathname)
    ? { key: pending.key, rowKey: pending.rowKey, steps: stepsOf(pending.action) }
    : null;
};

/** Runs the assistant's page actions: fills forms and walks the member through tours. */
export const PageActions = () => {
  const [filled, setFilled] = useState<Filled | null>(null);
  const [tour, setTour] = useState<TourRun | null>(null);
  const [startedKey, setStartedKey] = useState<string | null>(null);
  const started = usePendingTour();

  usePendingFill(setFilled);

  if (started && started.key !== startedKey) {
    setStartedKey(started.key);
    setTour(started);
  }

  useEffect(() => {
    if (!tour) return undefined;

    takePageAction(tour.key);
    setPageActionStatus(tour.rowKey, 'running');

    return () => dropRunningStatus(tour.rowKey);
  }, [tour]);

  const endTour = ({ rowKey }: TourRun, finished: boolean) => {
    setPageActionStatus(rowKey, finished ? 'done' : 'idle');
    setTour(null);
  };

  return (
    <>
      {filled && (
        <FillRings key={filled.key} targets={filled.targets} onDone={() => setFilled(null)} />
      )}
      {tour && (
        <GuidedTour key={tour.key} run={tour} onEnd={(finished) => endTour(tour, finished)} />
      )}
    </>
  );
};
