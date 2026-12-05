import { runAs, withOrg } from '@erxes/core-db';
import { type Request, type RequestHandler, type Response, Router } from 'express';
import { z } from 'zod';
import { config } from '~/config';
import { appLink } from '~/modules/email/email';
import { startedHere } from '~/modules/integrations/oauth.http';
import { openState, type State } from './oauth';
import { finishSignIn } from './signIn';

const CALLBACK = '/mcp-servers/oauth/callback';

const FINISH = '/mcp-servers/oauth/finish';

const SETTINGS = '/settings/assistant-connectors';

const EXPIRED = 'This sign-in expired. Start again from Settings.';

const NO_STATE = 'Start sign-in from Settings › Connectors.';

const ELSEWHERE =
  'This sign-in was started by another erxes account or browser. Start again from Settings.';

const Query = z.object({
  state: z.string().max(4000).optional(),
  code: z.string().max(4000).optional(),
  iss: z.string().max(2000).optional(),
  error: z.string().max(200).optional(),
});

const signInOf = (req: Request) => {
  const query = Query.safeParse(req.query);
  const state = query.success && query.data.state ? openState(query.data.state) : null;

  return (
    state && {
      state,
      code: query.data?.code,
      iss: query.data?.iss,
      error: query.data?.error,
    }
  );
};

const refuse = (res: Response, status: number, text: string) => {
  res.status(status).type('text/plain').send(text);
};

const settingsPage = (state: State, query: Record<string, string>) =>
  withOrg(state.orgId, (tx) => appLink(tx, `${SETTINGS}?${new URLSearchParams(query).toString()}`));

const finish: RequestHandler = async (req, res) => {
  const signIn = signInOf(req);

  if (!signIn) return refuse(res, 400, EXPIRED);

  const { state, code, iss } = signIn;
  const member = await startedHere(req, state);

  if (!member) return refuse(res, 403, ELSEWHERE);

  if (!code) return res.redirect(await settingsPage(state, { error: signIn.error ?? 'denied' }));

  try {
    const id = await runAs(member, () => finishSignIn(state, code, iss));

    res.redirect(await settingsPage(state, { connected: id }));
  } catch (error) {
    req.log.warn({ err: error, mcpServerId: state.serverId }, 'MCP sign-in failed');

    res.redirect(await settingsPage(state, { error: 'failed' }));
  }
};

const callback: RequestHandler = async (req, res, next) => {
  if (!Query.safeParse(req.query).data?.state) {
    if (config.integrations.oauthCallbackUrl) return refuse(res, 400, NO_STATE);

    return res.redirect(SETTINGS);
  }

  const signIn = signInOf(req);

  if (!signIn) return refuse(res, 400, EXPIRED);

  if (!config.integrations.oauthCallbackUrl) return finish(req, res, next);

  const { search } = new URL(req.originalUrl, 'http://core');

  return res.redirect(
    await withOrg(signIn.state.orgId, (tx) => appLink(tx, `/core/v1${FINISH}${search}`)),
  );
};

export const mcpOAuthRouter = Router().get(CALLBACK, callback).get(FINISH, finish);
