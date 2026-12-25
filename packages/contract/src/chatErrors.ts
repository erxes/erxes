import type { ErrorMap } from '@orpc/contract';
import { z } from 'zod';

/**
 * Team chat's errors: an archived channel takes no messages; only its admins write in an
 * announcement channel; the default channel keeps everyone; a bridged app refused the test message;
 * the server has no calls set up; the call is over; Cloudflare didn't open the call.
 */
export const CHAT_ERRORS = {
  CHANNEL_ARCHIVED: { status: 409 },
  POSTING_RESTRICTED: { status: 403 },
  DEFAULT_CHANNEL: { status: 409 },
  BRIDGE_REFUSED: { status: 400, data: z.object({ reason: z.string() }) },
  CALLS_OFF: { status: 409 },
  CALL_ENDED: { status: 409 },
  CALL_FAILED: { status: 502 },
} satisfies ErrorMap;
