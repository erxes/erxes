import { clamp, easeOutCubic, lerp } from './math';
import { AT_REST, moveAt, MOVES, type Motion, type MoveName } from './moves';

const LINE = 1.35;
const LINES = 4;
const STOPS = 4;
const READING = LINE * LINES;

/** How far the eyes travel along a line and down the page, in degrees. */
const YAW = 7;
const PITCH = 5;

/** What it does at the foot of each page, in turn. */
const FINALES: [MoveName, number][] = [
  ['flip', 1],
  ['shimmy', 1],
  ['skip', 1],
  ['stretch', 1],
  ['flip', -1],
  ['roll', 1],
];

const PAGES = FINALES.map(([name, side]) => ({
  name,
  side,
  seconds: READING + MOVES[name].seconds,
}));

export const WORK_SECONDS = PAGES.reduce((sum, page) => sum + page.seconds, 0);

/** Reads as people do: a quick look, a rest, the next word, with a small nod at each. */
const reading = (t: number): Motion => {
  const line = Math.floor(t / LINE);
  const at = ((t % LINE) / LINE) * STOPS;
  const stop = Math.floor(at);
  const moved = easeOutCubic(clamp((at - stop) / 0.4));
  // The first look of a line sweeps back from the end of the one before.
  const from = stop === 0 ? 1 : (stop - 1) / (STOPS - 1);
  const x = lerp(from, stop / (STOPS - 1), moved) * 2 - 1;
  const row = stop === 0 ? lerp(Math.max(line - 1, 0), line, moved) : line;

  return {
    ...AT_REST,
    squash: Math.sin(clamp((at - stop) / 0.55) * Math.PI) * (stop === 0 ? 0.07 : 0.035),
    yaw: x * YAW,
    pitch: PITCH - (row / (LINES - 1)) * PITCH * 2,
    x: x * 0.045,
  };
};

/** An agent at work: it reads a page line by line, ends it with a flourish, and turns to the next. */
export const workingMotion = (seconds: number): Motion => {
  let t = seconds % WORK_SECONDS;

  for (const page of PAGES) {
    if (t < READING) return reading(t);

    if (t < page.seconds) {
      const into = t - READING;
      const back = easeOutCubic(clamp(into / page.seconds / 0.12));
      const last = reading(READING - 0.001);
      const first = reading(0);

      return {
        ...(moveAt(page.name, into, page.side) ?? AT_REST),
        yaw: lerp(last.yaw, first.yaw, back),
        pitch: lerp(last.pitch, first.pitch, back),
      };
    }

    t -= page.seconds;
  }

  return AT_REST;
};
