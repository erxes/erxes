import {
  type PluginAgentKnowledgeRequest,
  type PluginAgentSetupRequest,
  type PluginJobDelivery,
  type PluginTransferRequest,
  type RecordAccessCheck,
} from '@erxes/core-contract';
import {
  type PluginAgentKnowledgeAnswer,
  type PluginAgentSetupAnswer,
  type PublicCall,
  verifyCoreAgentKnowledge,
  verifyCoreAgentSetup,
  verifyCoreAccessCheck,
  verifyCoreEvent,
  verifyCoreJob,
  verifyCoreTransfer,
  verifyPublicCall,
} from '@erxes/plugin-sdk';
import { once } from 'node:events';
import { createServer, type IncomingHttpHeaders } from 'node:http';

/** What the plugin answers: a status, its headers and its body. */
interface Answer {
  status: number;
  headers?: Record<string, string>;
  body?: string;
}

const agentAnswer = (
  answer: PluginAgentSetupAnswer | PluginAgentKnowledgeAnswer | number,
): Answer =>
  typeof answer === 'number' ? { status: answer } : { status: 200, body: JSON.stringify(answer) };

/**
 * A plugin's API that verifies each delivery like a plugin would and records
 * it: events at `/events`, jobs at `/jobs/<name>`, record access checks at
 * `/timelines/access`, transfer requests at `/transfer/<kind>`, public calls at `/public/*`,
 * agent setups at `/agents/<key>/setup`, agents' searches at `/agents/<key>/knowledge`. A job answers with the next status in `jobAnswers`,
 * then 204, once `answers.job` resolves; a check allows the records in `readable`; a transfer request gets what
 * `answers.transfer` returns, an agent setup what `answers.agentSetup` returns and a search what
 * `answers.agentKnowledge` does (a number is the status alone). `subjects` names each event's customer or company.
 */
export const pluginApi = async (coreUrl: string, plugin = 'hr') => {
  const received: { type: string; payload: Record<string, unknown> }[] = [];
  const subjects: { type: string; subjectType?: string; subjectId?: string }[] = [];
  const jobs: (PluginJobDelivery & { path: string; idempotencyKey: unknown })[] = [];
  const jobRequests: { authorization: string | undefined; raw: string }[] = [];
  const jobAnswers: number[] = [];
  const accessChecks: RecordAccessCheck[] = [];
  const readable = new Set<string>();
  const rejected: string[] = [];
  const transfers: (PluginTransferRequest & { path: string; idempotencyKey: unknown })[] = [];

  const agentSetups: (PluginAgentSetupRequest & { path: string })[] = [];
  const agentSearches: PluginAgentKnowledgeRequest[] = [];

  const answers: {
    job: () => Promise<void>;
    transfer: (request: PluginTransferRequest) => unknown;
    agentSetup: (request: PluginAgentSetupRequest) => PluginAgentSetupAnswer | number;
    agentKnowledge: (request: PluginAgentKnowledgeRequest) => PluginAgentKnowledgeAnswer | number;
  } = {
    job: () => Promise.resolve(),
    transfer: () => ({}),
    agentSetup: () => ({ instructions: 'You help.' }),
    agentKnowledge: () => ({ data: [] }),
  };

  const publicCalls: (PublicCall & {
    method: string;
    path: string;
    headers: IncomingHttpHeaders;
    raw: string;
  })[] = [];

  /** A public call: the setup page redirects (and tries to set a cookie), others say what came. */
  const receivePublic = async (
    method: string,
    path: string,
    headers: IncomingHttpHeaders,
    bytes: Buffer,
  ): Promise<Answer> => {
    // Bytes, as `express.raw` gives them: a body that isn't text verifies too.
    const call = await verifyPublicCall(headers.authorization, new Uint8Array(bytes), {
      coreUrl,
      plugin,
    });

    publicCalls.push({ ...call, method, path, headers, raw: bytes.toString() });

    if (path.startsWith('/public/github/setup'))
      return {
        status: 302,
        headers: { location: '/hr/settings/github', 'set-cookie': 'plugin=1' },
      };

    return {
      status: 200,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ orgId: call.orgId }),
    };
  };

  /** The status the plugin answers with, its headers and its body. */
  const receive = async (
    method: string,
    path: string,
    headers: IncomingHttpHeaders,
    bytes: Buffer,
  ): Promise<Answer> => {
    const raw = bytes.toString();

    try {
      if (path.startsWith('/public/')) return await receivePublic(method, path, headers, bytes);

      if (path === '/timelines/access') {
        const check = await verifyCoreAccessCheck(headers.authorization, raw, { coreUrl, plugin });

        accessChecks.push(check);

        return { status: 200, body: JSON.stringify({ allowed: readable.has(check.id) }) };
      }

      if (path.startsWith('/transfer/')) {
        const request = await verifyCoreTransfer(headers.authorization, raw, { coreUrl, plugin });

        transfers.push({ ...request, path, idempotencyKey: headers['idempotency-key'] });

        return { status: 200, body: JSON.stringify(answers.transfer(request)) };
      }

      if (/^\/agents\/[^/]+\/knowledge$/.test(path)) {
        const request = await verifyCoreAgentKnowledge(headers.authorization, raw, {
          coreUrl,
          plugin,
        });

        agentSearches.push(request);

        return agentAnswer(answers.agentKnowledge(request));
      }

      if (path.startsWith('/agents/')) {
        const request = await verifyCoreAgentSetup(headers.authorization, raw, {
          coreUrl,
          plugin,
        });

        agentSetups.push({ ...request, path });

        return agentAnswer(answers.agentSetup(request));
      }

      if (path.startsWith('/jobs/')) {
        jobRequests.push({ authorization: headers.authorization, raw });

        const job = await verifyCoreJob(headers.authorization, raw, { coreUrl, plugin });

        jobs.push({ ...job, path, idempotencyKey: headers['idempotency-key'] });

        const status = jobAnswers.shift() ?? 204;

        await answers.job();

        return { status };
      }

      const event = await verifyCoreEvent(headers.authorization, raw, { coreUrl, plugin });

      received.push({ type: event.type, payload: event.data.payload });
      subjects.push({
        type: event.type,
        subjectType: event.data.subjectType ?? undefined,
        subjectId: event.data.subjectId ?? undefined,
      });

      return { status: 204 };
    } catch (error) {
      rejected.push(String(error));

      return { status: 401 };
    }
  };

  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];

    req.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
    });
    req.on('end', () => {
      void receive(req.method ?? 'GET', req.url ?? '', req.headers, Buffer.concat(chunks)).then(
        ({ status, headers, body }) => res.writeHead(status, headers).end(body),
      );
    });
  }).listen(0);

  await once(server, 'listening');

  const address = server.address();

  if (!address || typeof address === 'string') throw new Error('not listening on a port');

  return {
    url: `http://127.0.0.1:${address.port}`,
    received,
    subjects,
    jobs,
    jobRequests,
    jobAnswers,
    accessChecks,
    readable,
    rejected,
    publicCalls,
    transfers,
    agentSetups,
    agentSearches,
    /** Set `answers.job`, `answers.transfer`, `answers.agentSetup` and `answers.agentKnowledge` to answer those requests. */
    answers,
    close: () => {
      server.closeAllConnections();

      return new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
};
