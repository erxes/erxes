import { z } from 'zod';
import { describe, expect, it } from 'vite-plus/test';
import { CountryPhoneCodes } from './CountryPhoneCodes';
import { CURRENCY_CODES } from './CurrencyCodes';
import { isCurrencyCode } from './currencyCode';

describe('currency codes', () => {
  it('recognizes every entry in the picker, including codes after line breaks', () => {
    for (const code of Object.keys(CURRENCY_CODES)) {
      expect(isCurrencyCode(code)).toBe(true);
    }
  });

  it.each([null, undefined, '', 'usd', ' USD', 'USD ', 'XXX'])('rejects %s', (code) => {
    expect(isCurrencyCode(code)).toBe(false);
  });
});

describe('phone country choices', () => {
  it('puts Mongolia first and sorts the remaining English names', () => {
    const [first, ...others] = z
      .array(
        z.object({
          code: z.string(),
          name: z.string(),
          flag: z.string(),
          dial_code: z.string(),
        }),
      )
      .parse(CountryPhoneCodes);

    expect(first).toMatchObject({ code: 'MN', name: 'Mongolia', flag: '🇲🇳', dial_code: '+976' });
    expect(others.find(({ code }) => code === 'JP')).toMatchObject({
      name: 'Japan',
      flag: '🇯🇵',
      dial_code: '+81',
    });
    const names = others.map(({ name }) => name);

    for (const [index, name] of names.slice(1).entries()) {
      expect(names[index].localeCompare(name)).toBeLessThanOrEqual(0);
    }
  });
});
