import { SaasOwnerChange, SaasWorkspace } from '@erxes/core-contract';
import { withOrg } from '@erxes/core-db';
import express, { Router, type Request, type Response } from 'express';
import { config } from '~/config';
import { fail, invalidInput } from '~/http/errors';
import { startSession } from '~/http/session';
import { sessionVersionOf } from '~/modules/auth/account.service';
import { supportLogin } from '~/modules/supportAccess/supportLogin';
import { z } from 'zod';
import { restoreWorkspace, startWorkspaceDeletion } from './deletion';
import { refreshEntitlements } from './entitlements';
import { redeemHandoff } from './handoff';
import { setWorkspaceOwner } from './owner';
import { applyWorkspace, platformAuthorized, workspaceUsage } from './workspace';

/**
 * erxes.io's door into core (`/core/v1/saas/*`), only with SAAS=true. Calls
 * from erxes.io carry `Authorization: Bearer <SAAS_PLATFORM_TOKEN>`:
 * - `PUT /organizations/:id`: create, rename, enable or disable a workspace, or name its Stripe customer;
 * - `POST /organizations/:id/refresh`: read its plugins from Stripe now (after a purchase);
 * - `GET /organizations/:id`: the workspace and its usage;
 * - `DELETE /organizations/:id`: lock the workspace now; 30 days later it is removed with all its
 *   data, plugin data and files (`?now=true`: at once). 202 with `deletedAt` and `purgeAt`; 404
 *   once it is gone;
 * - `POST /organizations/:id/restore`: undo a deletion before `purgeAt` (409 RESTORE_TOO_LATE after).
 * And the members' sign-in hand-off: `GET /login?token=` (also at erxes.io's
 * `/gateway/pl:core/core-login`), and erxes support's: `GET /support-login?token=`.
 */
export const saasRouter = Router();

const notSaas = () => fail('NOT_FOUND', 'Not a SaaS deployment');

const requirePlatform = (req: Request) => {
  if (!platformAuthorized(req.header('authorization'))) {
    throw fail('UNAUTHORIZED', 'erxes.io platform token required');
  }
};

saasRouter.use((_req, _res, next) => {
  if (!config.saas.enabled) throw notSaas();

  next();
});

saasRouter.put('/organizations/:id', express.json({ limit: '64kb' }), async (req, res) => {
  requirePlatform(req);

  const parsed = SaasWorkspace.safeParse(req.body);

  if (!parsed.success) throw invalidInput(parsed.error);

  const result = await applyWorkspace(req.params.id, parsed.data);

  res.status(result.created ? 201 : 200).json(result);
});

saasRouter.put('/organizations/:id/owner', express.json({ limit: '64kb' }), async (req, res) => {
  requirePlatform(req);

  const parsed = SaasOwnerChange.safeParse(req.body);

  if (!parsed.success) throw invalidInput(parsed.error);

  res.json(await setWorkspaceOwner(req.params.id, parsed.data));
});

saasRouter.post('/organizations/:id/refresh', async (req, res) => {
  requirePlatform(req);

  const row = await refreshEntitlements(req.params.id);

  if (!row) throw fail('NOT_FOUND', 'No such workspace');

  res.json({
    organizationStatus: row.orgStatus,
    plugins: row.plugins,
    bundles: row.bundles,
    lapsed: row.lapsed,
  });
});

saasRouter.get('/organizations/:id', async (req, res) => {
  requirePlatform(req);

  res.json(await workspaceUsage(req.params.id));
});

/** `?now=true`: remove it at once, with no restore window. */
const DeleteQuery = z.object({ now: z.stringbool().default(false) });

saasRouter.delete('/organizations/:id', async (req, res) => {
  requirePlatform(req);

  const query = DeleteQuery.safeParse(req.query);

  if (!query.success) throw invalidInput(query.error);

  const deleted = await startWorkspaceDeletion(req.params.id, query.data);

  if (!deleted) throw fail('NOT_FOUND', 'No such workspace');

  res.status(202).json({ organizationStatus: 'deleting', ...deleted });
});

saasRouter.post('/organizations/:id/restore', async (req, res) => {
  requirePlatform(req);

  await restoreWorkspace(req.params.id);

  res.json({ organizationStatus: 'active' });
});

/** Signs the member in from erxes.io's link, then opens the workspace. A refused link goes back to erxes.io. */
export const saasLogin = async (req: Request, res: Response) => {
  if (!config.saas.enabled) throw notSaas();

  const handoff = await redeemHandoff(
    typeof req.query.token === 'string' ? req.query.token : '',
    req.get('x-forwarded-host') ?? req.get('host'),
  ).catch((error: unknown) => {
    req.log.warn({ err: error }, 'erxes.io sign-in hand-off refused');

    return null;
  });

  if (!handoff) {
    res.redirect(302, `${config.saas.platformUrl}/?signin=failed`);

    return;
  }

  const { orgId, userId } = handoff;
  const sessionVersion = await withOrg(orgId, () => sessionVersionOf(userId));

  await startSession(req, res, { userId, orgId, sessionVersion });
  res.redirect(302, '/');
};

saasRouter.get('/login', saasLogin);

saasRouter.get('/support-login', supportLogin);
