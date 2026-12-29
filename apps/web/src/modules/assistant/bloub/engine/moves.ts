import { clamp, easeInOut, lerp, TAU } from './math';

/** What a move adds to an avatar at rest, so two moves can be summed. */
export interface Motion {
  /** Where the eyes go from their own gaze, in degrees. */
  yaw: number;
  pitch: number;
  /** Sideways and up, in body radii. */
  x: number;
  lift: number;
  /** Height the body loses, about its feet; below zero it stretches. */
  squash: number;
  /** Turns the whole avatar, face and all, about its middle. */
  spin: number;
}

export const AT_REST: Motion = { yaw: 0, pitch: 0, x: 0, lift: 0, squash: 0, spin: 0 };

export const addMotion = (a: Motion, b: Motion, share = 1): Motion => ({
  yaw: a.yaw + b.yaw * share,
  pitch: a.pitch + b.pitch * share,
  x: a.x + b.x * share,
  lift: a.lift + b.lift * share,
  squash: a.squash + b.squash * share,
  spin: a.spin + b.spin * share,
});

/** The same pose with its turn as the shortest way round, so easing out of it never unwinds. */
export const unwound = (motion: Motion): Motion => ({
  ...motion,
  spin: motion.spin - Math.round(motion.spin / TAU) * TAU,
});

interface Move {
  seconds: number;
  /** The move `k` of the way through, toward `side`: -1 is left and 1 right. */
  at: (k: number, side: number) => Partial<Motion>;
}

/** Up quickly, a hold, and back down. */
const hold = (k: number) => easeInOut(clamp(k / 0.22)) * (1 - easeInOut(clamp((k - 0.65) / 0.35)));

/** A spring let go: `times` swings that die away. */
const ring = (k: number, times: number) => Math.sin(k * TAU * times) * (1 - k) ** 1.6;

/** How squashed the body is through a jump: crouch, stretch, land, settle. */
const jumpSquash = (k: number) => {
  if (k < 0.24) return Math.sin((k / 0.24) * Math.PI * 0.5) * 0.2;

  if (k < 0.34) return lerp(0.2, -0.1, easeInOut((k - 0.24) / 0.1));

  if (k < 0.66) return lerp(-0.1, 0, easeInOut((k - 0.34) / 0.32));

  return ring((k - 0.66) / 0.34, 1.25) * 0.2;
};

const jump = (k: number, height: number, turns = 0) => {
  const air = clamp((k - 0.26) / 0.4);

  return {
    squash: jumpSquash(k) * (0.55 + height),
    lift: 4 * air * (1 - air) * height,
    spin: easeInOut(air) * TAU * turns,
  };
};

export const MOVES = {
  hop: { seconds: 0.8, at: (k, side) => ({ ...jump(k, 0.26), yaw: side * 5 * hold(k) }) },
  skip: {
    seconds: 1.2,
    at: (k, side) => ({
      ...jump((k * 2) % 1, k < 0.5 ? 0.22 : 0.34),
      x: Math.sin(k * TAU) * 0.08 * side,
    }),
  },
  flip: { seconds: 1.15, at: (k, side) => jump(k, 0.42, side) },
  tilt: {
    seconds: 1,
    at: (k, side) => ({ spin: side * 0.28 * hold(k), yaw: side * 6 * hold(k), pitch: 3 * hold(k) }),
  },
  perk: {
    seconds: 0.85,
    at: (k, side) => ({ squash: -0.13 * hold(k), yaw: side * 5 * hold(k), pitch: 5 * hold(k) }),
  },
  peek: {
    seconds: 1.25,
    at: (k, side) => {
      const across = easeInOut(clamp((k - 0.4) / 0.14));
      const way = side * lerp(1, -1, across) * hold(k);

      return { yaw: way * 9, x: way * 0.07, spin: way * 0.07 };
    },
  },
  duck: {
    seconds: 0.95,
    at: (k, side) => ({
      squash: 0.24 * hold(k),
      x: -side * 0.08 * hold(k),
      yaw: side * 6 * hold(k),
      pitch: 4 * hold(k),
    }),
  },
  stretch: {
    seconds: 1.5,
    at: (k) => ({
      squash: Math.sin(clamp(k / 0.3) * Math.PI) * 0.12 - 0.18 * hold(clamp((k - 0.25) / 0.75)),
      pitch: 6 * hold(clamp((k - 0.25) / 0.75)),
    }),
  },
  shimmy: {
    seconds: 0.95,
    at: (k, side) => ({ x: ring(k, 3) * 0.12 * side, spin: ring(k, 3) * 0.2 * side }),
  },
  shake: {
    seconds: 0.6,
    at: (k, side) => ({ x: ring(k, 3) * 0.09 * side, yaw: ring(k, 3) * 11 * side }),
  },
  squish: {
    seconds: 0.6,
    at: (k, side) => ({
      squash: Math.cos(k * TAU * 1.5) * (1 - k) ** 2 * 0.3 * clamp(k / 0.08),
      yaw: side * 4 * hold(k),
    }),
  },
  roll: {
    seconds: 1.3,
    at: (k, side) => ({
      x: Math.sin(easeInOut(k) * Math.PI) * 0.34 * side,
      spin: easeInOut(clamp(k / 0.86)) * TAU * side,
      squash: ring(clamp((k - 0.8) / 0.2), 1) * 0.1,
    }),
  },
  nod: {
    seconds: 0.3,
    at: (k, side) => ({
      squash: Math.sin(k * Math.PI) * 0.08,
      yaw: side * 2 * Math.sin(k * Math.PI),
    }),
  },
} satisfies Record<string, Move>;

export type MoveName = keyof typeof MOVES;

/** A move `seconds` in, or null once it is over. */
export const moveAt = (name: MoveName, seconds: number, side: number): Motion | null => {
  const move: Move = MOVES[name];

  return seconds < move.seconds ? { ...AT_REST, ...move.at(seconds / move.seconds, side) } : null;
};
