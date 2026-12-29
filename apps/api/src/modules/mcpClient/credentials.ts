import type { McpAuthKind } from '@erxes/core-contract/mcpServers';
import type { Db, mcpServers } from '@erxes/core-db';
import { decodeJwt } from 'jose';
import { z } from 'zod';
import { readSecret, saveSecret } from '~/modules/secrets/vault';

export type ServerRow = typeof mcpServers.$inferSelect;

export const Sealed = z.object({
  bearerToken: z.string().optional(),
  headers: z.array(z.object({ name: z.string(), value: z.string() })).optional(),
  clientSecret: z.string().optional(),
  accessToken: z.string().optional(),
  refreshToken: z.string().optional(),
  expiresAt: z.number().optional(),
  vaultConnectionId: z.string().optional(),
  vaultConnectionKey: z.string().optional(),
  vaultPlatform: z.string().optional(),
});

export type Sealed = z.infer<typeof Sealed>;

const VaultConnection = z.object({
  vaultConnectionId: z.string(),
  vaultConnectionKey: z.string(),
  vaultPlatform: z.string(),
});

/** An app's sign-in, which the app service holds for erxes. */
export type VaultConnection = z.infer<typeof VaultConnection>;

export const vaultOf = (sealed: Sealed) => VaultConnection.parse(sealed);

/** What a token that is a JWT says of itself, unverified; null for an opaque one. */
export const claimsOf = (token: string) => {
  try {
    return decodeJwt(token);
  } catch {
    return null;
  }
};

export const readSealed = async (tx: Db, secretId: string | null): Promise<Sealed> =>
  secretId ? Sealed.parse(JSON.parse(await readSecret(tx, secretId))) : {};

export const saveSealed = async (tx: Db, sealed: Sealed, secretId: string | null) => {
  const kept = Object.fromEntries(
    Object.entries(sealed).filter(([, value]) => value !== undefined),
  );

  return Object.keys(kept).length ? saveSecret(tx, JSON.stringify(kept), secretId) : null;
};

export const authHeaders = (auth: McpAuthKind, sealed: Sealed): Record<string, string> => {
  if (auth === 'bearer' && sealed.bearerToken) {
    return { authorization: `Bearer ${sealed.bearerToken}` };
  }

  if (auth === 'headers') {
    return Object.fromEntries((sealed.headers ?? []).map(({ name, value }) => [name, value]));
  }

  if (auth === 'oauth' && sealed.accessToken) {
    return { authorization: `Bearer ${sealed.accessToken}` };
  }

  return {};
};
