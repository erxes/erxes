import { usedTokens, withSystem } from '@erxes/core-db';
import { lt, sql } from 'drizzle-orm';

/**
 * Spends a single-use signed link: true the first time, false for one already used (a URL left
 * in a log or a browser's history). `exp` is the link's own, in Unix seconds; ids past theirs go.
 */
export const spendToken = (jti: string, exp: number) =>
  withSystem('single-use link', async (tx) => {
    await tx.delete(usedTokens).where(lt(usedTokens.expiresAt, sql`now() - interval '1 hour'`));

    const spent = await tx
      .insert(usedTokens)
      .values({ jti, expiresAt: new Date(exp * 1000) })
      .onConflictDoNothing()
      .returning({ jti: usedTokens.jti });

    return spent.length > 0;
  });
