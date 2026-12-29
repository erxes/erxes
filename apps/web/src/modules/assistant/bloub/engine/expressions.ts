import type { AssistantAppearance } from '@erxes/core-contract';
import { EYE_H, EYE_SPLIT, EYE_W, REST_GAZE, type EyeCfg, type Face } from './face';
import { lerp } from './math';

export type AvatarExpression = AssistantAppearance['expression'];

const eye = (w: number, h: number, tilt = 0, bend = 0): EyeCfg => ({ w, h, tilt, bend, open: 1 });

const pair = (w: number, h: number, tilt = 0, bend = 0): [EyeCfg, EyeCfg] => [
  eye(w, h, tilt, bend),
  eye(w, h, -tilt, bend),
];

const face = (yaw: number, pitch: number, roll: number, split: number, eyes: [EyeCfg, EyeCfg]) => ({
  gaze: { yaw, pitch, roll },
  split,
  eyes,
});

export const EXPRESSIONS: Record<AvatarExpression, Face> = {
  neutral: { gaze: REST_GAZE, split: EYE_SPLIT, eyes: pair(EYE_W, EYE_H) },
  attentive: face(5, 5, -3, 17, pair(0.34, 0.47)),
  surprised: face(3, 5, 0, 20, pair(0.42, 0.44)),
  excited: face(5, 3, 0, 20, pair(0.42, 0.52, -6)),
  happy: face(5, 5, 0, 20, pair(0.5, 0.13, 0, 0.11)),
  laughing: face(4, 8, 0, 21, pair(0.56, 0.14, 6, 0.16)),
  angry: face(3, 4, 0, 18, pair(0.38, 0.19, 24)),
  sad: face(3, -9, 0, 18, pair(0.28, 0.36, -24)),
  scared: face(2, -6, 0, 21, pair(0.36, 0.56)),
  wary: face(10, 4, -4, 18, [eye(0.3, 0.38), eye(0.34, 0.15)]),
  confused: face(-10, 4, 7, 19, [eye(0.34, 0.44), eye(0.34, 0.14, 10)]),
  curious: face(13, 7, -10, 18, [eye(0.34, 0.46), eye(0.29, 0.38)]),
  proud: face(5, 11, 0, 19, pair(0.38, 0.13, -8, 0.07)),
  shy: face(-14, -11, -5, 17, pair(0.25, 0.3)),
  bored: face(-15, 2, 0, 18, pair(0.36, 0.14)),
  sleepy: face(6, -5, -3, 19, pair(0.48, 0.12, 0, -0.09)),
};

const lerpEye = (a: EyeCfg, b: EyeCfg, t: number): EyeCfg => ({
  w: lerp(a.w, b.w, t),
  h: lerp(a.h, b.h, t),
  tilt: lerp(a.tilt, b.tilt, t),
  open: lerp(a.open, b.open, t),
  bend: lerp(a.bend, b.bend, t),
});

export const blendFace = (a: Face, b: Face, t: number): Face => ({
  gaze: {
    yaw: lerp(a.gaze.yaw, b.gaze.yaw, t),
    pitch: lerp(a.gaze.pitch, b.gaze.pitch, t),
    roll: lerp(a.gaze.roll, b.gaze.roll, t),
  },
  split: lerp(a.split, b.split, t),
  eyes: [lerpEye(a.eyes[0], b.eyes[0], t), lerpEye(a.eyes[1], b.eyes[1], t)],
});
