import {
  APPEARANCE_FRAME_COLORS,
  APPEARANCE_LAYOUTS,
  APPEARANCE_NAV_POSITIONS,
  CORE_APP_PATHS,
} from '@erxes/core-db/appearanceEnums';
import { z } from 'zod';
import { base } from './authBase';
import { AssistantPagePath } from './records';

export const AppearanceLayout = z.enum(APPEARANCE_LAYOUTS);
export const AppearanceNavPosition = z.enum(APPEARANCE_NAV_POSITIONS);
export const AppearanceFrameColor = z.enum(APPEARANCE_FRAME_COLORS);

export const CoreAppPath = z.enum(CORE_APP_PATHS);

export type CoreAppPath = z.infer<typeof CoreAppPath>;

const CORE_APP_PERMISSIONS: Record<CoreAppPath, string | null> = {
  chat: null,
  contacts: null,
  products: null,
  automations: 'automations.view',
  broadcasts: 'broadcasts.view',
  reports: 'contacts.view',
  objects: 'objects.view',
};

export const opensCoreApp = (
  path: CoreAppPath,
  can: (action: string) => boolean,
  opensPluginReport: boolean,
) => {
  const permission = CORE_APP_PERMISSIONS[path];

  return permission === null || can(permission) || (path === 'reports' && opensPluginReport);
};

export const StartPage = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .refine(
    (path) => AssistantPagePath.safeParse(`/${path}`).success,
    'an app path such as contacts',
  );

/** The signed-in member's layout around the app; a choice they never made reads as the default. */
export const Appearance = z.object({
  layout: AppearanceLayout.default('default'),
  /** The frame edge the app tabs sit on: top or left (`start`), bottom or right (`end`). */
  navPosition: AppearanceNavPosition.default('start'),
  frameColor: AppearanceFrameColor.default('indigo'),
  /** Whether an animated theme moves (aurora, snow, petals); off, its ground holds still. */
  animate: z.boolean().default(true),
  startPage: StartPage.nullable().default(null),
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
        'Change where the app tabs sit, the frame around the app and the app erxes opens on (startPage, null for Home); fields left out stay',
    })
    .input(
      z.object({
        layout: AppearanceLayout.optional(),
        navPosition: AppearanceNavPosition.optional(),
        frameColor: AppearanceFrameColor.optional(),
        animate: z.boolean().optional(),
        startPage: StartPage.nullable().optional(),
      }),
    )
    .output(Appearance),
};
