import { RECORDED_PAYMENT_METHODS } from '@erxes/core-db/enums';
import { z } from 'zod';

/** One method's share of a payment taken with several (12,000 cash + 8,000 card). */
export const MethodShare = z.object({
  method: z.enum(RECORDED_PAYMENT_METHODS),
  amount: z.int().min(1),
});
