import { blendFace } from './expressions';
import { blinkScale, eyePoses, type EyeCfg, type HeadGaze } from './face';
import { clamp, lerp, r2 } from './math';
import { addMotion, AT_REST, unwound, type Motion } from './moves';
import { blend, circle, closedPath, eyeStroke, radiusAtAngle, toPoints } from './outline';
import type { Dot, Pose } from './poses';

interface RenderedEye {
  d: string;
  width: number;
  matrix: string;
  alpha: number;
  /** The light in it, which only an open eye has room for. */
  glint: { x: number; y: number; r: number };
}

export interface BotFrame {
  bodyPath: string;
  bodyMatrix: string;
  eyes: RenderedEye[];
  dots: Dot[];
}

export interface Look {
  yaw: number;
  pitch: number;
  mix: number;
  wander: number;
}

export const NO_LOOK: Look = { yaw: 0, pitch: 0, mix: 0, wander: 1 };

export const lerpLook = (a: Look, b: Look, t: number): Look => ({
  yaw: lerp(a.yaw, b.yaw, t),
  pitch: lerp(a.pitch, b.pitch, t),
  mix: lerp(a.mix, b.mix, t),
  wander: lerp(a.wander, b.wander, t),
});

export const blendPose = (a: Pose, b: Pose, t: number): Pose => ({
  ...blendFace(a, b, t),
  sil: blend(a.sil, b.sil, t),
  motion: addMotion(addMotion(AT_REST, unwound(a.motion), 1 - t), b.motion, t),
  wander: lerp(a.wander, b.wander, t),
  eyeAlpha: lerp(a.eyeAlpha, b.eyeAlpha, t),
  dots: [
    ...a.dots.map((d) => ({ ...d, opacity: d.opacity * (1 - t) })),
    ...b.dots.map((d) => ({ ...d, opacity: d.opacity * t })),
  ],
});

export interface FrameInput {
  pose: Pose;
  motion: Motion;
  gaze: HeadGaze;
  lid: number;
  offX: number;
  offY: number;
  breath: number;
  eyeShift: { x: number; y: number };
  scale: number;
}

const toMatrix = (values: number[]) =>
  `matrix(${values.map((v) => Math.round(v * 1000) / 1000).join(',')})`;

const glintOf = ({ w, h }: EyeCfg, scale: number) => {
  const width = Math.min(w, h) * scale;

  return {
    x: r2(-width * 0.14),
    y: r2(-h * scale * 0.24),
    r: r2(width * 0.23 * clamp((width - 20) / 5)),
  };
};

const paths = new WeakMap<number[], string>();

/** A shape's outline, drawn once: idle bodies share their profile, and only their matrix moves. */
const pathOf = (radii: number[], scale: number) => {
  const known = paths.get(radii);

  if (known) return known;

  const path = closedPath(toPoints({ ...circle(), radii }, scale));

  paths.set(radii, path);

  return path;
};

const renderEyes = ({ pose, motion, gaze, lid, offX, offY, eyeShift, scale }: FrameInput) => {
  if (pose.eyeAlpha <= 0.01) return [];

  const poses = eyePoses(gaze, scale, pose.split);
  const cos = Math.cos(motion.spin);
  const sin = Math.sin(motion.spin);
  const turn = (x: number, y: number) => [x * cos - y * sin, x * sin + y * cos] as const;

  return ([0, 1] as const).flatMap((i): RenderedEye[] => {
    const e = poses[i];
    const cfg = pose.eyes[i];

    if (e.depth <= 0.02) return [];

    const fit = radiusAtAngle(pose.sil.radii, Math.atan2(e.y, e.x) - pose.sil.rot);
    const phi = (cfg.tilt * Math.PI) / 180;
    const cp = Math.cos(phi);
    const sp = Math.sin(phi);
    const k = blinkScale(Math.min(lid, cfg.open));

    const [a, b] = turn(e.a * cp + e.c * sp, (e.b * cp + e.d * sp) * k);
    const [c, d] = turn(-e.a * sp + e.c * cp, (-e.b * sp + e.d * cp) * k);
    const [x, y] = turn(e.x * fit + eyeShift.x * scale, e.y * fit + eyeShift.y * scale);
    const matrix = [a, b, c, d, x + offX * scale, y + offY * scale];

    return [
      {
        ...eyeStroke(cfg.w * scale, cfg.h * scale, cfg.bend * scale),
        matrix: toMatrix(matrix),
        alpha: pose.eyeAlpha * Math.min(1, Math.max(0, e.depth / 0.12)),
        glint: glintOf(cfg, scale),
      },
    ];
  });
};

export const buildFrame = (input: FrameInput): BotFrame => {
  const { pose, motion, offX, offY, breath, scale } = input;
  const { radii, cx, cy } = pose.sil;
  const sx = pose.sil.sx * (1 + motion.squash * 0.7);
  const sy = pose.sil.sy * (1 - motion.squash) * breath;
  const cos = Math.cos(pose.sil.rot + motion.spin);
  const sin = Math.sin(pose.sil.rot + motion.spin);

  return {
    bodyPath: pathOf(radii, scale),
    bodyMatrix: toMatrix([
      cos * sx,
      sin * sy,
      -sin * sx,
      cos * sy,
      (cx + offX) * scale,
      (cy + offY) * scale,
    ]),
    eyes: renderEyes(input),
    dots: pose.dots
      .filter((p) => p.opacity > 0.01 && p.r > 0.0005)
      .map((p) => ({ ...p, x: (p.x + offX) * scale, y: (p.y + offY) * scale, r: p.r * scale })),
  };
};
