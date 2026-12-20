import { useTranslation } from 'react-i18next';
import { i18n } from '~/i18n';

/** A plural key's base: `points_one` and `points_other` are both `points`. */
type PluralBase<K extends string> = K extends `${infer Base}_${'one' | 'other'}` ? Base : K;

/** Every dotted key of a strings object, plural forms as their base. */
export type WordKey<T, Prefix extends string = ''> = {
  [K in keyof T & string]: T[K] extends string
    ? `${Prefix}${PluralBase<K>}`
    : WordKey<T[K], `${Prefix}${K}.`>;
}[keyof T & string];

/** What a string fills in: `{{points}}`, and `count` for its plural form. */
type Values = Record<string, string | number>;

/**
 * A module's own strings under `ns`, in English and Mongolian, loaded with the module's chunk
 * rather than the app's. Returns the module's translator hook; a key that isn't in the English
 * strings doesn't compile.
 */
export const moduleWords = <T extends object>(ns: string, en: T, mn: T) => {
  i18n.addResourceBundle('en', ns, en, true, false);
  i18n.addResourceBundle('mn', ns, mn, true, false);

  const useWords = () => {
    const { t } = useTranslation(ns);

    return (key: WordKey<T> & string, values?: Values): string => {
      const text: string = key;

      return values ? t(text, values) : t(text);
    };
  };

  return useWords;
};
