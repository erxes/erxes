import type { ErrorMap } from '@orpc/contract';
import { z } from 'zod';

/**
 * Team chat's errors: an archived channel takes no messages; only its admins write in an
 * announcement channel; the default channel keeps everyone; a bridged app refused the test message.
 */
export const CHAT_ERRORS = {
  CHANNEL_ARCHIVED: { status: 409 },
  POSTING_RESTRICTED: { status: 403 },
  DEFAULT_CHANNEL: { status: 409 },
  BRIDGE_REFUSED: { status: 400, data: z.object({ reason: z.string() }) },
} satisfies ErrorMap;
