import {
  caller,
  type Db,
  integrationOAuthApps,
  type McpOAuthMeta,
  newId,
  requestOrgId,
  withOrg,
} from '@erxes/core-db';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { fail } from '~/http/errors';
import { lockKeys } from '~/lib/locks';
import { logger } from '~/logger';
import { recordAudit } from '~/modules/audit/audit.service';
import { readSecret, saveSecret } from '~/modules/secrets/vault';
import { callbackUrl, registerErxes } from './oauth';

const App = z.object({
  clientId: z.string().min(1),
  clientSecret: z.string().min(1).optional(),
  redirectUri: z.string(),
});

type App = z.infer<typeof App>;

export type SignInTest = { ready: true; app: App } | { ready: false; refused: string | null };

export const signInRefused = (refused: string | null) =>
  refused
    ? fail('MCP_REFUSED', `${refused}: use a token or your own app`)
    : fail('NOT_SET_UP', "Add the client id from the server's developer settings");

const keyOf = (meta: McpOAuthMeta) => `mcp:${meta.authorizationServer}`;

const storedRow = async (tx: Db, key: string) => {
  const [row] = await tx
    .select({ secretId: integrationOAuthApps.secretId })
    .from(integrationOAuthApps)
    .where(eq(integrationOAuthApps.key, key))
    .limit(1);

  return row ?? null;
};

const storedApp = async (tx: Db, key: string, redirectUri: string) => {
  const row = await storedRow(tx, key);
  const app = row ? App.parse(JSON.parse(await readSecret(tx, row.secretId))) : null;

  return app?.redirectUri === redirectUri ? app : null;
};

const keepApp = (key: string, host: string, app: App) =>
  withOrg(requestOrgId(), async (tx) => {
    await lockKeys(tx, [`mcp-app:${requestOrgId()}:${key}`]);

    const first = await storedApp(tx, key, app.redirectUri);

    if (first) return first;

    const row = await storedRow(tx, key);
    const value = JSON.stringify(app);

    if (row) {
      await saveSecret(tx, value, row.secretId);
      await tx
        .update(integrationOAuthApps)
        .set({ updatedAt: sql`now()` })
        .where(eq(integrationOAuthApps.key, key));
    } else {
      await tx.insert(integrationOAuthApps).values({
        id: newId(),
        key,
        secretId: await saveSecret(tx, value),
        createdBy: caller('user').userId,
      });
    }

    await recordAudit(tx, {
      action: 'mcp_server.app_registered',
      targetType: 'mcp_server',
      targetId: key,
      targetLabel: host,
      metadata: { clientId: app.clientId },
    });

    return app;
  });

export const testSignIn = async (meta: McpOAuthMeta, at?: string): Promise<SignInTest> => {
  const key = keyOf(meta);

  const { redirectUri, stored } = await withOrg(requestOrgId(), async (tx) => {
    const uri = at ?? (await callbackUrl(tx));

    return { redirectUri: uri, stored: await storedApp(tx, key, uri) };
  });

  if (stored) return { ready: true, app: stored };

  const { registrationEndpoint } = meta;

  if (!registrationEndpoint) return { ready: false, refused: null };

  const host = URL.parse(meta.authorizationServer)?.host ?? meta.authorizationServer;

  const answer = await registerErxes({ ...meta, registrationEndpoint }, redirectUri).catch(
    (error: unknown) => {
      logger.warn(
        { err: error, authorizationServer: meta.authorizationServer },
        'mcp registration',
      );

      return { refused: `${host} did not answer the sign-in check` };
    },
  );

  if ('refused' in answer) return { ready: false, refused: answer.refused };

  return { ready: true, app: await keepApp(key, host, { ...answer, redirectUri }) };
};
