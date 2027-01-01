import { z } from 'zod';

export const TurnPayload = z.object({
  workId: z.string(),
  memberId: z.string(),
  input: z.string().optional(),
});

export type TurnPayload = z.infer<typeof TurnPayload>;

export const WakePayload = z.object({ workId: z.string() });
