import type { AssistantAppearance } from '@erxes/core-contract';
import { TAU } from './math';
import {
  SAMPLES,
  circle,
  hullOfCircles,
  profileFromPolygon,
  regularPolygonProfile,
  superellipseProfile,
  unionOfCirclesProfile,
} from './outline';

export type AvatarBody = AssistantAppearance['body'];

const normalize = (radii: number[], max = 1) => {
  const peak = Math.max(...radii);

  return peak <= 0 ? radii : radii.map((r) => (r * max) / peak);
};

const pebble = normalize(
  Array.from({ length: SAMPLES }, (_, i) => {
    const a = (i / SAMPLES) * TAU;

    return 1 + 0.075 * Math.cos(2 * a + 0.5) + 0.035 * Math.cos(3 * a + 2.1);
  }),
  1.02,
);

const cloud = normalize(
  unionOfCirclesProfile([
    { x: -0.44, y: 0.2, r: 0.54 },
    { x: 0.46, y: 0.2, r: 0.5 },
    { x: 0.02, y: 0.3, r: 0.6 },
    { x: -0.24, y: -0.3, r: 0.48 },
    { x: 0.3, y: -0.24, r: 0.44 },
  ]),
  1.02,
);

export const BODIES: Record<AvatarBody, number[]> = {
  circle: circle().radii,
  pebble,
  squircle: normalize(superellipseProfile(4.2), 1.15),
  capsule: profileFromPolygon(
    hullOfCircles({ x: -0.42, y: 0, r: 0.62 }, { x: 0.42, y: 0, r: 0.62 }),
  ),
  triangle: regularPolygonProfile(3, 1.12, 0.34, -90),
  hexagon: regularPolygonProfile(6, 1.04, 0.26, 0),
  cloud,
  drop: normalize(
    profileFromPolygon(hullOfCircles({ x: 0, y: 0.26, r: 0.74 }, { x: 0, y: -0.9, r: 0.12 })),
    1.04,
  ),
};
