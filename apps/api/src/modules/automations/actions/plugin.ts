import {
  caller,
  type Db,
  pluginInstallations,
  plugins,
  type StoredPluginManifest,
} from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { postOutbound } from '~/lib/outbound';
import { signJwt } from '~/lib/signing';
import { type CallContext, idempotencyKey, parseBody } from './context';

const CORE_CALL_TYP = 'erxes-core-call+jwt';

export interface ActionPlugin {
  name: string;
  manifest: StoredPluginManifest | null;
}

/** The active plugin and manifest action for `<plugin>.<…>`, or null when unavailable. */
export const findPluginAction = async (tx: Db, type: string) => {
  const name = type.split('.')[0] ?? '';

  const [row] = await tx
    .select({
      name: plugins.name,
      manifest: plugins.manifest,
      status: pluginInstallations.status,
    })
    .from(plugins)
    .innerJoin(pluginInstallations, eq(pluginInstallations.plugin, plugins.name))
    .where(eq(plugins.name, name))
    .limit(1);

  const action =
    row?.status === 'active'
      ? row.manifest?.actions?.find((item) => item.type === type)
      : undefined;

  return row && action ? { plugin: { name: row.name, manifest: row.manifest }, action } : null;
};

/** The plugin that owns an action type (`<plugin>.<…>`), active in the organisation, or an error. */
export const pluginForAction = async (tx: Db, type: string) => {
  const found = await findPluginAction(tx, type);

  if (!found) throw new Error(`No action ${type} (is its plugin installed?)`);

  return found.plugin;
};

/**
 * A plugin's action: POST `{ input, context }` to
 * `<api.url>/automations/actions/<type>` with a 5-minute core token (`aud` the
 * plugin) and an `Idempotency-Key` (`<run>:<step>`), so a retry is safe.
 */
export const runPluginAction = async (ctx: CallContext, plugin: ActionPlugin, type: string) => {
  const url = plugin.manifest?.api?.url;

  if (!url) throw new Error(`${plugin.name} has no API address in its manifest`);

  const token = await signJwt(
    {
      org: ctx.orgId,
      user: caller('user').userId,
      automation: ctx.automation.id,
      run: ctx.run.id,
      step: ctx.step.id,
    },
    {
      typ: CORE_CALL_TYP,
      audience: plugin.name,
      subject: `automation:${ctx.automation.id}`,
      expiresInSeconds: 300,
    },
  );

  const response = await postOutbound(
    `${url.replace(/\/+$/, '')}/automations/actions/${type}`,
    JSON.stringify({
      input: ctx.input,
      context: { event: ctx.context.event, subject: ctx.context.subject, steps: ctx.context.steps },
    }),
    {
      'Content-Type': 'application/json',
      'User-Agent': 'erxes-automations/1',
      Authorization: `Bearer ${token}`,
      'Idempotency-Key': idempotencyKey(ctx),
    },
    { timeoutMs: 30_000 },
  );

  if (response.status < 200 || response.status >= 300) {
    throw new Error(`${plugin.name} answered ${response.status}: ${response.body.slice(0, 300)}`);
  }

  return parseBody(response.body);
};
