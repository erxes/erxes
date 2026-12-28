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

const HTML_ERROR_START =
  /^\s*(?:(?:(?:error|http)[:\s]+)?(\d{3})\b(?:[ \t]+[A-Za-z]+(?:[ \t]+[A-Za-z]+){0,3})?(?:\s*[:\-–]\s*|\s+))?(?:<!--[\s\S]{0,200}?-->\s*){0,4}(?:<!doctype\s+html\b|<html\b)/i;

const HTML_DOCUMENT = /<!doctype\s+html\b|<\/html>|<(?:head|body|title)\b/i;

/**
 * Turns a raw HTML error page from an upstream proxy or WAF (such as Cloudflare's 403 block page)
 * into a short plain message, keeping any leading HTTP status code and dropping the markup.
 */
export const htmlErrorMessage = (text: string) => {
  const match = HTML_ERROR_START.exec(text);

  if (!match || !HTML_DOCUMENT.test(text)) return null;

  const status = match[1];

  return status
    ? `The AI service returned an unexpected error (${status}). Try again in a moment.`
    : 'The AI service returned an unexpected error. Try again in a moment.';
};
