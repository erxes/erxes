import { z } from 'zod';

export const TurnPayload = z.object({
  workId: z.string(),
  turnId: z.string().optional(),
  memberId: z.string(),
  input: z.string().optional(),
  /** What the member who gave the work asked for, in the first turn. */
  note: z.string().optional(),
});

export type TurnPayload = z.infer<typeof TurnPayload>;

export const WakePayload = z.object({
  workId: z.string(),
  /** What it was snoozed until: snoozed again meanwhile, another wake comes for it. */
  until: z.iso.datetime(),
});
