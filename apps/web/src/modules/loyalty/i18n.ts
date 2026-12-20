import { moduleWords } from '~/lib/moduleWords';
import { en } from './i18n.en';
import { mn } from './i18n.mn';

/** The loyalty screens' translator (Settings › Loyalty programmes and the records' Points tab). */
export const useLoyaltyT = moduleWords('core-loyalty', en, mn);

export type LoyaltyT = ReturnType<typeof useLoyaltyT>;
