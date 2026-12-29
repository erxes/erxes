import type { z } from 'zod';
import { coreKey } from './coreKey';
import { hmacSha256, safeEqual } from './crypto';

/**
 * A short-lived token core hands out and reads back: an OAuth state, a ticket. Its body is readable
 * JSON, only core can sign it, and one made for another `purpose` never opens.
 */
export const signedToken = <T extends { expiresAt: number }>(
  purpose: string,
  schema: z.ZodType<T>,
) => {
  const signed = (body: string) => hmacSha256(coreKey(purpose), body, 'base64url');

  return {
    seal: (content: T) => {
      const body = Buffer.from(JSON.stringify(content)).toString('base64url');

      return `${body}.${signed(body)}`;
    },
    /** What the token holds; null when core didn't sign it or its time is up. */
    open: (token: string) => {
      const [body = '', signature = ''] = token.split('.');

      if (!safeEqual(signature, signed(body))) return null;

      const content = schema.safeParse(
        JSON.parse(Buffer.from(body, 'base64url').toString('utf8')),
      ).data;

      return content && content.expiresAt > Date.now() ? content : null;
    },
  };
};
