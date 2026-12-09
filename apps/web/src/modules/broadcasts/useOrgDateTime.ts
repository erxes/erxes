import { useFormat } from 'erxes-ui';
import { useSession } from '~/modules/auth/session';
import { inZone } from '~/lib/timeZones';

/**
 * A date and time on the organization's clock, as the list, the scheduler and the calendar show
 * them, so a broadcast reads the same time everywhere whatever the viewer's own zone.
 */
export const useOrgDateTime = () => {
  const fmt = useFormat();
  const { timezone } = useSession().organization;

  return (value: Date | string) => fmt.dateTime(inZone(value, timezone));
};
