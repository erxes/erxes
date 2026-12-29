import type { AutomationSchedule } from '@erxes/core-contract';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const units = (count: number, one: string) => `${count} ${count === 1 ? one : `${one}s`}`;

/** Short human description of a recurring automation schedule. */
export const scheduleText = (trigger: AutomationSchedule) => {
  switch (trigger.every) {
    case 'minute':
      return `Every ${units(trigger.interval ?? 15, 'minute')}`;
    case 'hour': {
      const hours = trigger.interval ?? 1;

      return `Every ${hours > 1 ? units(hours, 'hour') : 'hour'} at :${trigger.at.slice(3)}`;
    }

    case 'day':
      return `Every day at ${trigger.at}`;
    case 'week': {
      const days = trigger.weekdays?.length ? trigger.weekdays : [1];

      return `Every ${days.map((day) => WEEKDAYS[day - 1]).join(', ')} at ${trigger.at}`;
    }

    default:
      return `Monthly on day ${trigger.dayOfMonth ?? 1} at ${trigger.at}`;
  }
};
