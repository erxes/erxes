import { z } from 'zod';

export const TurnPayload = z.object({
  workId: z.string(),
  input: z.string().optional(),
});

export type TurnPayload = z.infer<typeof TurnPayload>;
