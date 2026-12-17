import { nice, ticks } from 'd3-array';
import type { formatter } from 'erxes-ui';

export type Format = ReturnType<typeof formatter>;

const TICKS = 4;

/** From here a number is written in short ("12.4K"): the full one no longer fits a label. */
const SHORT_FROM = 10_000;

const LONG_FROM = 1_000_000;

const CURRENCY_SIGN = /^\p{Sc}$/u;

/**
 * A chart's value axis: zero is always on it, its ends are round numbers (or the values' own
 * ends when `tight`), and `at` places a value as a share of the axis, from 0 at the low end to
 * 100 at the high end.
 */
export const axisOf = (values: number[], ends: 'round' | 'tight' = 'round') => {
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const [roundMin, roundMax] = nice(low, high, TICKS);
  // With nothing but zeros the axis still needs a length.
  const flat = low === high;
  const [min, max] = ends === 'tight' ? [low, flat ? 1 : high] : [roundMin, flat ? 1 : roundMax];

  return {
    ticks: ticks(min, max, TICKS),
    at: (value: number) => ((value - min) / (max - min)) * 100,
  };
};

export type Axis = ReturnType<typeof axisOf>;

/** The parts of one total: the total, and each part's share of it in percent. A loss is no part. */
export const sharesOf = (values: number[]) => {
  const parts = values.map((value) => Math.max(0, value));
  const total = parts.reduce((sum, part) => sum + part, 0);

  return { total, shares: parts.map((part) => (total > 0 ? (part / total) * 100 : 0)) };
};

/** A share as it is read: whole percents, with one decimal under ten ("4.6%"). */
export const shareText = (share: number) =>
  `${share >= 10 ? Math.round(share) : Math.round(share * 10) / 10}%`;

const MOST_DECIMALS = 3;

const SMALL_DECIMALS = 4;

/** The decimals a short number may take, fewest first. */
const SHORT_DECIMALS = [1, 2, MOST_DECIMALS];

/** An axis tick is a round number, so two decimals write it exactly: "1.25B". */
const TICK_DECIMALS = 2;

/**
 * The fewest decimals that keep the chart's short numbers apart: 1.35 and 1.43 billion are both
 * "1.4B" with one, so they take two.
 */
const shortDecimals = (format: Format, values: number[]) => {
  const sizes = [...new Set(values.map(Math.abs))].filter((size) => size >= SHORT_FROM);

  const apart = (decimals: number) =>
    new Set(sizes.map((size) => format.compact(size, decimals))).size === sizes.length;

  return SHORT_DECIMALS.find(apart) ?? MOST_DECIMALS;
};

/** How a chart writes its numbers: a currency sign before, "%" after, any other unit after a space. */
export const valueWriter = (format: Format, unit: string | undefined, values: number[]) => {
  const peak = Math.max(0, ...values.map(Math.abs));
  const decimals = shortDecimals(format, values);
  const sign = unit !== undefined && (unit === '%' || CURRENCY_SIGN.test(unit));

  const withUnit = (text: string) => {
    if (!unit) return text;

    if (CURRENCY_SIGN.test(unit)) return `${unit}${text}`;

    return unit === '%' ? `${text}%` : `${text} ${unit}`;
  };

  const written = (value: number, text: (size: number) => string, bare = false) =>
    `${value < 0 ? '−' : ''}${bare ? text(Math.abs(value)) : withUnit(text(Math.abs(value)))}`;

  // A number under one keeps the decimals that tell 0.001 from 0.002.
  const whole = (size: number) =>
    format.number(size, { maxDecimals: size > 0 && size < 1 ? SMALL_DECIMALS : 2 });

  const shortFrom = (from: number) => (size: number) =>
    size >= from ? format.compact(size, decimals) : whole(size);

  const tickText = (size: number) =>
    peak >= SHORT_FROM ? format.compact(size, TICK_DECIMALS) : whole(size);

  return {
    /** The number in full, for a table or a tooltip: "₮84,400,000". */
    full: (value: number) => written(value, whole),
    /** For a label on a mark: "₮84.4M", in full under 10,000. */
    short: (value: number) => written(value, shortFrom(SHORT_FROM)),
    /** For a label with room beside it: in full under a million. */
    long: (value: number) => written(value, shortFrom(LONG_FROM)),
    /**
     * For an axis: every tick in the same style, short once the axis reaches 10,000. A unit that
     * is a word is written once, on the tick that `names` it, never on each.
     */
    tick: (value: number, names = false) => written(value, tickText, !sign && !names),
  };
};

export type ValueWriter = ReturnType<typeof valueWriter>;
