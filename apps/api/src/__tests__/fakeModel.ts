import { once } from 'node:events';
import { createServer, type IncomingHttpHeaders, type ServerResponse } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import type { AssistantProvider, coreContract } from '@erxes/core-contract';
import type { ContractRouterClient } from '@orpc/contract';
import { z } from 'zod';

const ChatRequest = z.looseObject({
  model: z.string(),
  stream: z.boolean().optional(),
  messages: z.array(
    z.looseObject({
      role: z.string(),
      content: z.union([
        z.string(),
        z.array(z.looseObject({ text: z.string().optional() })),
        z.null(),
      ]),
      tool_call_id: z.string().optional(),
    }),
  ),
  tools: z.array(z.looseObject({ function: z.looseObject({ name: z.string() }) })).optional(),
});

export type ChatRequest = z.infer<typeof ChatRequest>;

/** The tokens a streamed reply reports, as a provider's last chunk does. */
interface Tokens {
  prompt: number;
  completion: number;
  cached?: number;
}

export type Reply =
  | { text: string; delayMs?: number; reasoning?: string; tokens?: Tokens }
  | {
      tool: string;
      input: Record<string, unknown>;
      delayMs?: number;
      reasoning?: string;
      tokens?: Tokens;
    }
  | {
      tools: { tool: string; input: Record<string, unknown> }[];
      delayMs?: number;
      reasoning?: string;
      tokens?: Tokens;
    }
  /** The provider refuses the request, as with no credit left (402). */
  | { status: number; error: string; details?: Record<string, string> }
  /** A proxy or WAF answers with a raw HTML error page instead of JSON. */
  | { status: number; html: string };

export type Script = (request: ChatRequest) => Reply;

export const TITLE_TOKENS = { prompt: 30, completion: 5 };

export type Titles = (prompt: string) => string;

export const textOf = (content: ChatRequest['messages'][number]['content']) =>
  typeof content === 'string' ? content : (content ?? []).map((part) => part.text ?? '').join('');

const isTitleRequest = (request: ChatRequest) =>
  request.messages.some((message) => textOf(message.content).includes('short title'));

/**
 * The new time sent when a minute passes during a reply, which would come after a tool's result.
 * One that also tells of another section stays.
 */
const isClockUpdate = (message: ChatRequest['messages'][number]) => {
  const sections = textOf(message.content).match(
    /^(Updated|Removed) system prompt section "\w+"/gm,
  );

  return sections?.length === 1 && sections[0].endsWith('"clock"');
};

export const firstWords: Titles = (prompt) =>
  prompt
    .replace(/[?!.]+$/, '')
    .split(/\s+/)
    .slice(0, 6)
    .join(' ');

const titleOf = (request: ChatRequest, titles: Titles) =>
  titles(textOf(request.messages.findLast((message) => message.role === 'user')?.content ?? null));

export const userTextOf = (request: ChatRequest | undefined) => {
  const content = request?.messages.findLast((row) => row.role === 'user')?.content;

  return typeof content === 'string'
    ? content
    : (content ?? []).map((part) => part.text ?? '').join('\n');
};

export const lastToolResult = (request: ChatRequest) => {
  const last = request.messages.at(-1);

  return last?.role === 'tool' ? textOf(last.content) : null;
};

export const systemOf = (request: ChatRequest) =>
  request.messages
    .filter((message) => message.role === 'system')
    .map((message) => textOf(message.content))
    .join('\n');

export const isSummaryRequest = (request: ChatRequest) =>
  systemOf(request).includes('context summarization');

/** Messages that are together more than the recent tokens a summary keeps word for word. */
export const LONG_REPORTS = ['North', 'East', 'South', 'West'].map(
  (side) => `${side}: ${'stock report line '.repeat(1600)}`,
);

const toolResultsSinceQuestion = (request: ChatRequest) =>
  request.messages
    .slice(request.messages.findLastIndex((message) => message.role === 'user') + 1)
    .filter((message) => message.role === 'tool').length;

export const inSteps =
  (...replies: Reply[]): Script =>
  (request) =>
    replies[toolResultsSinceQuestion(request)] ?? { text: 'Done.' };

const chunk = (delta: Record<string, unknown>, finish: string | null = null) =>
  `data: ${JSON.stringify({
    id: 'chatcmpl-test',
    object: 'chat.completion.chunk',
    created: 1,
    model: 'kimi-k3',
    choices: [{ index: 0, delta, finish_reason: finish }],
  })}\n\n`;

type Answer = Exclude<Reply, { status: number }>;

const streamReply = async (res: ServerResponse, reply: Answer, calls: number) => {
  res.writeHead(200, { 'content-type': 'text/event-stream' });

  if (reply.reasoning) res.write(chunk({ role: 'assistant', reasoning_content: reply.reasoning }));

  if ('tools' in reply) {
    if (reply.delayMs) await sleep(reply.delayMs);

    res.write(
      chunk({
        role: 'assistant',
        tool_calls: reply.tools.map((item, index) => ({
          index,
          id: `call_${calls}_${index}`,
          type: 'function',
          function: { name: item.tool, arguments: JSON.stringify(item.input) },
        })),
      }),
    );
    res.write(chunk({}, 'tool_calls'));
  } else if ('tool' in reply) {
    if (reply.delayMs) await sleep(reply.delayMs);

    res.write(
      chunk({
        role: 'assistant',
        tool_calls: [
          {
            index: 0,
            id: `call_${calls}`,
            type: 'function',
            function: { name: reply.tool, arguments: JSON.stringify(reply.input) },
          },
        ],
      }),
    );
    res.write(chunk({}, 'tool_calls'));
  } else {
    for (const word of reply.text.split(/(?<= )/)) {
      res.write(chunk({ role: 'assistant', content: word }));

      if (reply.delayMs) await sleep(reply.delayMs);
    }

    res.write(chunk({}, 'stop'));
  }

  if (reply.tokens) {
    const { prompt, completion, cached } = reply.tokens;

    const usage = {
      prompt_tokens: prompt,
      completion_tokens: completion,
      ...(cached ? { prompt_tokens_details: { cached_tokens: cached } } : {}),
    };

    res.write(`data: ${JSON.stringify({ id: 'chatcmpl-test', choices: [], usage })}\n\n`);
  }

  res.end('data: [DONE]\n\n');
};

const jsonReply = (res: ServerResponse, reply: Answer) => {
  const text = 'text' in reply ? reply.text : '';
  const { prompt = 1, completion = 1 } = reply.tokens ?? {};

  res.writeHead(200, { 'content-type': 'application/json' }).end(
    JSON.stringify({
      id: 'chatcmpl-test',
      object: 'chat.completion',
      created: 1,
      model: 'kimi-k3',
      choices: [{ index: 0, message: { role: 'assistant', content: text }, finish_reason: 'stop' }],
      usage: {
        prompt_tokens: prompt,
        completion_tokens: completion,
        total_tokens: prompt + completion,
      },
    }),
  );
};

export const connectProvider = (
  client: ContractRouterClient<typeof coreContract>,
  apiKey: string,
  provider: AssistantProvider = 'kimi',
  name = `${provider} (tests)`,
) => client.integrations.connect({ key: provider, name, keys: { apiKey } });

const refused = (
  apiKey: string | ((authorization: string | undefined) => boolean) | null,
  headers: IncomingHttpHeaders,
) => {
  if (apiKey === null) return (headers.authorization ?? headers['x-api-key']) !== undefined;

  if (typeof apiKey === 'function') return !apiKey(headers.authorization);

  return headers.authorization !== `Bearer ${apiKey}`;
};

export const fakeModel = async (
  apiKey: string | ((authorization: string | undefined) => boolean) | null,
  port = 0,
) => {
  const requests: ChatRequest[] = [];
  const headers: IncomingHttpHeaders[] = [];

  const state: {
    script: Script;
    titles: Titles;
    models: string[];
    owners: Record<string, string>;
    names: Record<string, string>;
    listStatus: number;
  } = {
    script: () => ({ text: 'Hello there' }),
    titles: firstWords,
    models: ['kimi-k3', 'kimi-embedding-v1'],
    owners: {},
    names: {},
    listStatus: 200,
  };

  const listed = (id: string) => {
    const owner = state.owners[id];
    const name = state.names[id];

    return {
      id,
      created: 1,
      ...(owner ? { owned_by: owner } : {}),
      ...(name ? { name } : {}),
    };
  };

  const server = createServer((req, res) => {
    let raw = '';

    req.on('data', (data: Buffer) => {
      raw += data.toString();
    });
    req.on('end', () => {
      headers.push(req.headers);

      if (refused(apiKey, req.headers)) {
        res.writeHead(401, { 'content-type': 'application/json' }).end(
          JSON.stringify({
            error: { message: `Invalid key ${String(req.headers.authorization)}` },
          }),
        );

        return;
      }

      if (req.url?.endsWith('/models')) {
        res
          .writeHead(state.listStatus, { 'content-type': 'application/json' })
          .end(JSON.stringify({ data: state.models.map(listed) }));

        return;
      }

      const sent = ChatRequest.parse(JSON.parse(raw));

      const request = {
        ...sent,
        messages: sent.messages.filter((message) => !isClockUpdate(message)),
      };

      requests.push(request);

      const reply = isTitleRequest(request)
        ? { text: titleOf(request, state.titles), tokens: TITLE_TOKENS }
        : state.script(request);

      if ('status' in reply) {
        if ('html' in reply) {
          res
            .writeHead(reply.status, { 'content-type': 'text/html; charset=utf-8' })
            .end(reply.html);
        } else {
          res
            .writeHead(reply.status, { 'content-type': 'application/json' })
            .end(JSON.stringify({ error: { message: reply.error, ...reply.details } }));
        }
      } else if (request.stream) void streamReply(res, reply, requests.length);
      else jsonReply(res, reply);
    });
  }).listen(port);

  await once(server, 'listening');

  const address = server.address();

  if (!address || typeof address === 'string') throw new Error('not listening on a port');

  return {
    url: `http://127.0.0.1:${address.port}/v1`,
    requests,
    headers,
    chats: () => requests.filter((request) => !isTitleRequest(request)),
    lastToolResult: () => {
      const last = requests.filter((request) => !isTitleRequest(request)).at(-1);

      return last ? (lastToolResult(last) ?? '') : '';
    },
    script: (next: Script) => {
      state.script = next;
    },
    titles: (next: Titles) => {
      state.titles = next;
    },
    models: (
      ids: string[],
      status = 200,
      owners: Record<string, string> = {},
      names: Record<string, string> = {},
    ) => {
      state.models = ids;
      state.owners = owners;
      state.names = names;
      state.listStatus = status;
    },
    close: () => {
      server.closeAllConnections();

      return new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
};
