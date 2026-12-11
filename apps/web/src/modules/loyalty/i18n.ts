import { useTranslation } from 'react-i18next';
import { i18n } from '~/i18n';
import { en } from './i18n.en';
import { mn } from './i18n.mn';

/** Strings of the loyalty screens: Settings › Loyalty programmes and the records' Points tab. */
const LOYALTY_NS = 'core-loyalty';

i18n.addResourceBundle('en', LOYALTY_NS, en, true, false);

i18n.addResourceBundle('mn', LOYALTY_NS, mn, true, false);

/** A plural key's base: `points_one` and `points_other` are both `points`. */
type PluralBase<K extends string> = K extends `${infer Base}_${'one' | 'other'}` ? Base : K;

type Leaves<T, Prefix extends string = ''> = {
  [K in keyof T & string]: T[K] extends string
    ? `${Prefix}${PluralBase<K>}`
    : Leaves<T[K], `${Prefix}${K}.`>;
}[keyof T & string];

/** A key of the loyalty strings, checked against the English ones. */
export type LoyaltyKey = Leaves<typeof en>;

/** What a string fills in: `{{points}}`, and `count` for its plural form. */
type Values = Record<string, string | number>;

/** The loyalty screens' translator; a key that isn't in the strings doesn't compile. */
export const useLoyaltyT = () => {
  const { t } = useTranslation(LOYALTY_NS);

  return (key: LoyaltyKey, values?: Values): string => (values ? t(key, values) : t(key));
};

export type LoyaltyT = ReturnType<typeof useLoyaltyT>;
