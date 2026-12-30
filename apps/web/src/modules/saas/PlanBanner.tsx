import { paths } from '~/lib/paths';
import type { SubscriptionInfo } from '@erxes/core-contract';
import { stored, useFormat } from 'erxes-ui';
import { useAtom } from 'jotai';
import { BANNER_LINK, PageBanner } from '~/components/PageBanner';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { useMinuteClock } from '~/lib/useMinuteClock';
import { usePlan } from './usePlan';

/** The plugins whose leaving the plan the member hid with "Don't show again", kept per browser. */
const hiddenState = stored({
  key: 'erxes:plan:hidden-read-only',
  schema: z.array(z.string()),
  initial: [],
});

/** One time a plugin left the plan: leaving again ends on another date, so it shows again. */
const departureOf = ({ code, readOnlyUntil }: SubscriptionInfo['plugins'][number]) =>
  `${code}:${readOnlyUntil}`;

/**
 * One line above every page when the subscription needs attention: the
 * workspace disabled on erxes.io (red), a plugin read-only after leaving the
 * plan (red, until the member hides it), a payment retrying (amber). Nothing otherwise, never
 * self-hosted.
 */
export const PlanBanner = () => {
  const { t } = useTranslation('workspace', { keyPrefix: 'plan' });
  const fmt = useFormat();
  const { data } = usePlan();
  const now = useMinuteClock();
  const [hidden, setHidden] = useAtom(hiddenState);

  if (!data?.saas) return null;

  const disabled = data.organizationStatus !== 'active';

  const readOnly = data.plugins.filter(
    (plugin) => plugin.access === 'read_only' && !hidden.includes(departureOf(plugin)),
  );

  const [firstReadOnly] = readOnly;
  const retrying = data.plugins.filter((plugin) => plugin.status === 'past_due');
  let severe = true;
  let message: string;

  if (disabled) {
    message = t('banner-disabled', 'This workspace is disabled on erxes.io.');
  } else if (firstReadOnly) {
    message = t(
      'banner-read-only',
      '{{plugins}} left your plan: read-only until {{date}}, then turned off. Buy it again to keep using it.',
      {
        plugins: readOnly.map((plugin) => plugin.title).join(', '),
        date: fmt.date(firstReadOnly.readOnlyUntil ?? new Date(now).toISOString()),
      },
    );
  } else if (retrying.length) {
    severe = false;
    message = t(
      'banner-past-due',
      "The payment for {{plugins}} didn't go through; erxes.io is retrying. Update your card to keep them.",
      {
        plugins: retrying.map((plugin) => plugin.title).join(', '),
      },
    );
  } else {
    return null;
  }

  return (
    <PageBanner severe={severe} message={message}>
      <Link to={paths.settings.plan} className={BANNER_LINK}>
        {t('see-plan', 'See your plan')}
      </Link>
      {data.manageUrl && (
        <a href={data.manageUrl} target="_blank" rel="noreferrer" className={BANNER_LINK}>
          {t('manage', 'Manage on erxes.io')}
        </a>
      )}
      {!disabled && firstReadOnly && (
        <button
          type="button"
          className={BANNER_LINK}
          onClick={() => setHidden([...hidden, ...readOnly.map(departureOf)])}
        >
          {t('hide', "Don't show again")}
        </button>
      )}
    </PageBanner>
  );
};
