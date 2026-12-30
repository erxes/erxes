import { format } from 'date-fns';
import { enUS } from 'react-day-picker/locale/en-US';
import { mn } from 'react-day-picker/locale/mn';

/**
 * react-day-picker's English, with each day button named "Monday, November 30, 2026". Its own
 * "November 30th" lacks the "30" the button shows, which is what voice control users say.
 */
const en: typeof enUS = {
  ...enUS,
  labels: {
    ...enUS.labels,
    labelDayButton: (date, modifiers) => {
      const label = format(date, 'EEEE, MMMM d, y', { locale: enUS });
      const named = modifiers.today ? `Today, ${label}` : label;

      return modifiers.selected ? `${named}, selected` : named;
    },
  },
};

/** The calendar's words ("Go to the Next Month") in the language of a date-fns locale. */
export const calendarLocale = (code: string) => (code === mn.code ? mn : en);
