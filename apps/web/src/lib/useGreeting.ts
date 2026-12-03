import { useTranslation } from 'react-i18next';
import { useMinuteClock } from '~/lib/useMinuteClock';
import { useSession } from '~/modules/auth/session';

const greetingKey = (hour: number) => {
  if (hour < 12) return 'good-morning';

  return hour < 18 ? 'good-afternoon' : 'good-evening';
};

/** "Good morning, Saraa": the time of day and the member's first name, refreshed each minute. */
export const useGreeting = () => {
  const { user } = useSession();
  const { t } = useTranslation('common', { keyPrefix: 'home' });
  const now = new Date(useMinuteClock());
  const name = user.fullName?.trim().split(/\s+/)[0] || user.username || user.email;

  return { now, greeting: t(greetingKey(now.getHours()), { name }) };
};
