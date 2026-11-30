import { z } from 'zod';

const Refusal = z.object({
  code: z.literal('insufficient_credits'),
  buy_url: z.unknown().optional(),
});

const RefusalBody = z.union([
  Refusal,
  z.object({ error: Refusal }).transform(({ error }) => error),
]);

const BuyUrl = z.url({ protocol: /^https?$/ });

const jsonIn = (text: string): unknown => {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');

  if (start < 0 || end < start) return null;

  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
};

export const outOfAiCredits = (text: string) => {
  const refusal = RefusalBody.safeParse(jsonIn(text));

  if (!refusal.success) return null;

  return { buyUrl: BuyUrl.safeParse(refusal.data.buy_url).data ?? null };
};
