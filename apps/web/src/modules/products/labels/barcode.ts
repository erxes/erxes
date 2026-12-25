import JsBarcode from 'jsbarcode';

type BarcodeFormat = 'EAN13' | 'EAN8' | 'CODE128';

/** The white space a scanner needs on each side, in bars. */
const QUIET_BARS: Record<BarcodeFormat, number> = { EAN13: 11, EAN8: 7, CODE128: 10 };

/** Whether the last digit is the check digit the others give (EAN-13 and EAN-8). */
const hasCheckDigit = (digits: string) => {
  const sum = Array.from(digits, Number)
    .toReversed()
    .reduce((total, digit, index) => total + digit * (index % 2 ? 3 : 1), 0);

  return sum % 10 === 0;
};

/**
 * How a barcode prints: 13 or 8 digits with a right check digit as the EAN on factory goods,
 * else Code 128, which holds any Latin text. Null when it has letters no scanner reads.
 */
export const barcodeFormat = (value: string): BarcodeFormat | null => {
  if (/^\d{13}$/.test(value) && hasCheckDigit(value)) return 'EAN13';

  if (/^\d{8}$/.test(value) && hasCheckDigit(value)) return 'EAN8';

  return /^[ -~]+$/.test(value) ? 'CODE128' : null;
};

/**
 * The barcode as `1` for a bar and `0` for a gap, the white space on each side, and how many
 * bars wide it is with both.
 */
export const encodeBarcode = (value: string) => {
  const format = barcodeFormat(value);

  if (!format) return null;

  // JsBarcode fills in an object's `encodings` instead of drawing.
  const drawn: { encodings?: { data: string }[] } = {};

  JsBarcode(drawn, value, { format, flat: true });

  const bars = drawn.encodings?.map((part) => part.data).join('') ?? '';

  const quiet = QUIET_BARS[format];

  return { bars, quiet, total: bars.length + 2 * quiet };
};
