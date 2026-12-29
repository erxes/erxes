import { EYE_H, EYE_SPLIT, EYE_W, REST_GAZE, type EyeCfg, type Face } from './face';
import { TAU, clamp, easeOutCubic } from './math';
import { AT_REST, type Motion } from './moves';
import { circle, type Silhouette } from './outline';
import { WORK_SECONDS, workingMotion } from './working';

export interface Dot {
  x: number;
  y: number;
  r: number;
  opacity: number;
}

export interface Pose extends Face {
  sil: Silhouette;
  motion: Motion;
  /** How freely the eyes wander of themselves, from 0 to 1. */
  wander: number;
  eyeAlpha: number;
  dots: Dot[];
}

export type AvatarState = 'idle' | 'working' | 'thinking' | 'wink';

export interface StateDef {
  morph: number;
  duration: number;
  blinkIn: boolean;
  ownBody: boolean;
  ownFace: boolean;
  frozenAt: number;
  pose: (local: number) => Pose;
}

const pair = (w: number, h: number): [EyeCfg, EyeCfg] => [
  { w, h, open: 1, tilt: 0, bend: 0 },
  { w, h, open: 1, tilt: 0, bend: 0 },
];

const base = (over: Partial<Pose> = {}): Pose => ({
  sil: circle(),
  motion: AT_REST,
  wander: 1,
  gaze: { ...REST_GAZE },
  split: EYE_SPLIT,
  eyes: pair(EYE_W, EYE_H),
  eyeAlpha: 1,
  dots: [],
  ...over,
});

const DOT_X = [-0.557, -0.013, 0.532] as const;
const DOT_R = 0.165;
const DOT_PEAK = 1.25;

const dotPulse = (t: number, index: number) => {
  const p = ((((t - index * 0.5) / 1.5) % 1) + 1) % 1;

  return clamp((p < 0.5 ? 0.5 - 0.5 * Math.cos(p * TAU) : 0) * 2);
};

const thinking = (t: number) => {
  const emerge = 0.3 + 0.7 * easeOutCubic(clamp(t / 0.3));

  const side = (x: number, index: number): Dot => {
    const k = dotPulse(t, index);

    return { x: x * emerge, y: 0, r: DOT_R * (1 + (DOT_PEAK - 1) * k), opacity: 0.55 + 0.45 * k };
  };

  const middle = DOT_R * (1 + (DOT_PEAK - 1) * dotPulse(t, 1));

  return base({
    sil: circle({ cx: DOT_X[1], sx: middle, sy: middle }),
    eyeAlpha: 0,
    dots: [side(DOT_X[0], 0), side(DOT_X[2], 2)],
  });
};

export const STATES: Record<AvatarState, StateDef> = {
  idle: {
    duration: 2.4,
    morph: 0.45,
    blinkIn: false,
    ownBody: false,
    ownFace: false,
    frozenAt: 1,
    pose: () => base(),
  },
  working: {
    duration: WORK_SECONDS,
    morph: 0.35,
    blinkIn: true,
    ownBody: false,
    ownFace: false,
    frozenAt: 0,
    pose: (t) => base({ motion: workingMotion(t), wander: 0 }),
  },
  thinking: {
    duration: 2.6,
    morph: 0.4,
    blinkIn: true,
    ownBody: true,
    ownFace: true,
    frozenAt: 1.1,
    pose: thinking,
  },
  wink: {
    duration: 1.6,
    morph: 0.3,
    blinkIn: true,
    ownBody: false,
    ownFace: true,
    frozenAt: 0.8,
    pose: () =>
      base({
        gaze: { yaw: -5, pitch: 5, roll: 6 },
        split: 19,
        eyes: [
          { w: 0.34, h: 0.46, open: 1, tilt: 0, bend: 0 },
          { w: 0.48, h: 0.13, open: 1, tilt: 0, bend: 0.1 },
        ],
      }),
  },
};
