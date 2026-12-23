import { STREAM_TOPICS } from '@erxes/core-db/enums';
import { z } from 'zod';

export const StreamTopic = z.union([
  z.enum(STREAM_TOPICS),
  z.templateLiteral(['timeline:', z.string(), ':', z.string()]),
  z.templateLiteral(['automations.runs:', z.string()]),
  z.templateLiteral(['webhooks.deliveries:', z.string()]),
  z.templateLiteral(['broadcasts:', z.string()]),
  z.templateLiteral(['chat:', z.string()]),
  z.templateLiteral(['plugin:', z.string(), ':', z.string()]),
]);

export type StreamTopic = z.infer<typeof StreamTopic>;

export const StreamChanged = z.object({ topics: z.array(StreamTopic) });

export type StreamChanged = z.infer<typeof StreamChanged>;

/**
 * `typing`: a member or AI employee is writing in a conversation the listener is in, or in its
 * thread `threadId`. It comes again every 3 seconds while they write; a message of theirs sent
 * after `at` ends it.
 */
export const StreamTyping = z.object({
  channelId: z.string(),
  threadId: z.string().nullable(),
  userId: z.string(),
  at: z.iso.datetime(),
});

export type StreamTyping = z.infer<typeof StreamTyping>;
