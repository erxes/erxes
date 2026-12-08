import {
  APPEARANCE_FRAME_COLORS,
  APPEARANCE_LAYOUTS,
  APPEARANCE_NAV_POSITIONS,
} from '@erxes/core-db/appearanceEnums';
import { z } from 'zod';
import { base } from './authBase';

export const AppearanceLayout = z.enum(APPEARANCE_LAYOUTS);
export const AppearanceNavPosition = z.enum(APPEARANCE_NAV_POSITIONS);
export const AppearanceFrameColor = z.enum(APPEARANCE_FRAME_COLORS);

/** The signed-in member's layout around the app; a choice they never made reads as the default. */
export const Appearance = z.object({
  layout: AppearanceLayout.default('default'),
  /** The frame edge the app tabs sit on: top or left (`start`), bottom or right (`end`). */
  navPosition: AppearanceNavPosition.default('start'),
  frameColor: AppearanceFrameColor.default('indigo'),
  /** Whether an animated theme moves (aurora, snow, petals); off, its ground holds still. */
  animate: z.boolean().default(true),
});

export type Appearance = z.infer<typeof Appearance>;

/** The signed-in member's own appearance choices, kept on the account. */
export const appearanceContract = {
  updateAppearance: base
    .route({
      method: 'POST',
      path: '/auth/appearance',
      summary: 'Change my appearance',
      description:
        'Change where the app tabs sit and the frame around the app; fields left out stay',
    })
    .input(
      z.object({
        layout: AppearanceLayout.optional(),
        navPosition: AppearanceNavPosition.optional(),
        frameColor: AppearanceFrameColor.optional(),
        animate: z.boolean().optional(),
      }),
    )
    .output(Appearance),
};
