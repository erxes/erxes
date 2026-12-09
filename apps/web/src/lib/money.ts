import { amountStep } from 'erxes-ui';

/** The decimals a currency's amounts have: 2 for USD (step 0.01), 0 for JPY. */
export const currencyDecimals = (currency: string) =>
  Math.max(0, Math.round(-Math.log10(amountStep(currency))));
