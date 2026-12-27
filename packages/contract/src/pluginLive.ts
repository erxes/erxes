import { oc } from '@orpc/contract';
import { z } from 'zod';
import { Id } from './common';
import { COMMON_ERRORS } from './errors';

/** Live update topic: `leave-requests`, `leave:wKbpQmWs3Aj7WXjc2` (record ids are mixed case). */
export const LiveTopic = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/, 'letters, digits and . _ : -');

const base = oc.errors(COMMON_ERRORS);

/** Live signals to a plugin's open UIs (in `pluginsContract`). */
export const pluginLiveContract = {
  signal: base
    .route({
      method: 'POST',
      path: '/plugins/live',
      summary: 'Tell a plugin’s screens to refresh',
      description:
        "Tell the plugin's open UIs something changed (plugins with live:write); no data, UIs refetch",
    })
    .input(
      z.object({
        topics: z.array(LiveTopic).min(1).max(50),
        userIds: z.array(Id).max(1000).optional(),
      }),
    )
    .output(z.object({ ok: z.literal(true) })),
};
