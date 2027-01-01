import { z } from 'zod';

export const TurnPayload = z.object({
  workId: z.string(),
  memberId: z.string(),
  input: z.string().optional(),
  /** What the member who gave the work asked for, in the first turn. */
  note: z.string().optional(),
});

export type TurnPayload = z.infer<typeof TurnPayload>;

export const WakePayload = z.object({ workId: z.string() });
