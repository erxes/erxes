import countryToCurrency from 'country-to-currency';
import { z } from 'zod';

const isCountry = (code: string): code is keyof typeof countryToCurrency =>
  Object.hasOwn(countryToCurrency, code);

/** Every country `Country` accepts (ISO 3166-1 alpha-2), for pickers. */
export const COUNTRIES = Object.keys(countryToCurrency);

/** An ISO 3166-1 alpha-2 country code (`MN`, `US`, `DE`). */
export const Country = z
  .string()
  .trim()
  .toUpperCase()
  .refine(isCountry, 'an ISO 3166 country code, like MN or US');

/** An ISO 4217 currency code (`MNT`, `USD`, `EUR`). */
export const Currency = z
  .string()
  .trim()
  .toUpperCase()
  .refine(
    (code) => Intl.supportedValuesOf('currency').includes(code),
    'an ISO 4217 currency code, like MNT or USD',
  );

export type Currency = z.infer<typeof Currency>;

/** Every IANA time zone this runtime knows, `UTC` first. */
export const timeZones = () => ['UTC', ...Intl.supportedValuesOf('timeZone')];

/**
 * A named zone the runtime can use, by any of its IANA names: one browser lists
 * `Asia/Kolkata` where Node lists `Asia/Calcutta`. Offsets (`+08:00`) are no zone.
 */
export const isTimeZone = (zone: string) => {
  if (/^[+-]/.test(zone)) return false;

  try {
    return Boolean(new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone);
  } catch {
    return false;
  }
};

/** An IANA time zone (`Asia/Ulaanbaatar`, `UTC`). */
export const TimeZone = z
  .string()
  .trim()
  .max(60)
  .refine(isTimeZone, 'a time zone like Asia/Ulaanbaatar or UTC');

/**
 * Primary zone for every country with multiple IANA zones (`Intl.Locale.getTimeZones()` sorts
 * alphabetically, so e.g. `MN` lists `Asia/Hovd` before `Asia/Ulaanbaatar` and `US` lists
 * `America/Adak` before `America/New_York`).
 */
const PRIMARY_TIMEZONES: Partial<Record<string, readonly string[]>> = {
  AQ: ['Antarctica/McMurdo'],
  AR: ['America/Argentina/Buenos_Aires', 'America/Buenos_Aires'],
  AU: ['Australia/Sydney'],
  BR: ['America/Sao_Paulo'],
  CA: ['America/Toronto'],
  CD: ['Africa/Kinshasa'],
  CL: ['America/Santiago'],
  CN: ['Asia/Shanghai'],
  CY: ['Asia/Nicosia'],
  DE: ['Europe/Berlin'],
  EC: ['America/Guayaquil'],
  ES: ['Europe/Madrid'],
  FM: ['Pacific/Pohnpei', 'Pacific/Ponape'],
  GL: ['America/Nuuk', 'America/Godthab'],
  ID: ['Asia/Jakarta'],
  KI: ['Pacific/Tarawa'],
  KZ: ['Asia/Almaty'],
  MH: ['Pacific/Majuro'],
  MN: ['Asia/Ulaanbaatar'],
  MX: ['America/Mexico_City'],
  MY: ['Asia/Kuala_Lumpur'],
  NZ: ['Pacific/Auckland'],
  PF: ['Pacific/Tahiti'],
  PG: ['Pacific/Port_Moresby'],
  PS: ['Asia/Hebron'],
  PT: ['Europe/Lisbon'],
  RU: ['Europe/Moscow'],
  UA: ['Europe/Kyiv', 'Europe/Kiev'],
  UM: ['Pacific/Wake'],
  US: ['America/New_York'],
  UZ: ['Asia/Tashkent'],
};

interface LocaleWithTimeZones {
  getTimeZones?: () => string[];
}

const localeTimeZones = (country: string): string[] => {
  try {
    const locale: Intl.Locale & LocaleWithTimeZones = new Intl.Locale(`und-${country}`);

    return locale.getTimeZones?.() ?? [];
  } catch {
    return [];
  }
};

/** Default IANA time zone for a country, when the client did not send a browser or edge zone. */
export const timezoneOfCountry = (country: string | null | undefined): string | null => {
  const code = country?.trim().toUpperCase();

  if (!code || !isCountry(code)) return null;

  const preferred = PRIMARY_TIMEZONES[code]?.find(isTimeZone);

  if (preferred) return preferred;

  return localeTimeZones(code).find(isTimeZone) ?? null;
};

/** The currency a country uses, to suggest one when an organisation picks its country. */
export const currencyOfCountry = (country: string): string | null =>
  isCountry(country) ? countryToCurrency[country] : null;

/**
 * How many decimals a currency has (USD and MNT 2, JPY 0, KWD 3). Amounts are
 * integers in the currency's smallest unit: $12.50 → 1250, ¥500 → 500.
 */
export const currencyDigits = (currency: string): number =>
  new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
    .maximumFractionDigits ?? 2;

/** `currencyDigits`, or 2 for a missing or unknown code. */
export const safeCurrencyDigits = (currency: string | null | undefined) => {
  const code = currency?.trim().toUpperCase();

  if (!code) return 2;

  try {
    return currencyDigits(code);
  } catch {
    return 2;
  }
};

/**
 * Formats an integer minor-unit amount for display without repeating the currency code:
 * 3300000 MNT → "33,000.00", 1250 USD → "12.50", 500 JPY → "500", 12500 KWD → "12.500".
 */
export const formatMinorAmount = (minor: number, currency?: string | null): string => {
  const digits = safeCurrencyDigits(currency);

  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(minor / 10 ** digits);
};
