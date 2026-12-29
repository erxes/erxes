import { once } from 'node:events';
import { createServer, type ServerResponse } from 'node:http';
import { z } from 'zod';

const ResponsesRequest = z.looseObject({
  model: z.string(),
  stream: z.boolean().optional(),
  instructions: z.string().optional(),
  tools: z.array(z.unknown()).optional(),
  reasoning: z.looseObject({ effort: z.string().optional() }).optional(),
  input: z.array(z.looseObject({ type: z.string().optional(), output: z.unknown().optional() })),
});

type ResponsesRequest = z.infer<typeof ResponsesRequest>;

type Reply =
  | { text: string; thinking?: string }
  | { tool: string; input: Record<string, unknown> }
  | { status: number; error: string };

const event = (res: ServerResponse, body: Record<string, unknown>) =>
  res.write(`event: ${String(body['type'])}\ndata: ${JSON.stringify(body)}\n\n`);

const USAGE = {
  input_tokens: 10,
  output_tokens: 5,
  total_tokens: 15,
  input_tokens_details: { cached_tokens: 0 },
  output_tokens_details: { reasoning_tokens: 0 },
};

const streamAnswer = (res: ServerResponse, reply: Exclude<Reply, { status: number }>) => {
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  event(res, { type: 'response.created', response: { id: 'resp_secret', status: 'in_progress' } });

  let index = 0;

  if ('text' in reply && reply.thinking) {
    const summary = [{ type: 'summary_text', text: reply.thinking }];
    const item = { type: 'reasoning', id: 'rs_1', summary: [], encrypted_content: 'enc_sig' };

    event(res, { type: 'response.output_item.added', output_index: index, item });
    event(res, {
      type: 'response.reasoning_summary_text.delta',
      output_index: index,
      summary_index: 0,
      delta: reply.thinking,
    });
    event(res, {
      type: 'response.output_item.done',
      output_index: index,
      item: { ...item, summary },
    });
    index += 1;
  }

  if ('tool' in reply) {
    const item = {
      type: 'function_call',
      id: 'fc_1',
      call_id: 'call_1',
      name: reply.tool,
      arguments: JSON.stringify(reply.input),
      status: 'completed',
    };

    event(res, {
      type: 'response.output_item.added',
      output_index: index,
      item: { ...item, arguments: '' },
    });
    event(res, { type: 'response.output_item.done', output_index: index, item });
  } else {
    const item = { type: 'message', id: 'msg_1', role: 'assistant', status: 'in_progress' };
    const content = [{ type: 'output_text', text: reply.text, annotations: [] }];

    event(res, {
      type: 'response.output_item.added',
      output_index: index,
      item: { ...item, content: [] },
    });
    event(res, {
      type: 'response.content_part.added',
      output_index: index,
      content_index: 0,
      part: { type: 'output_text', text: '' },
    });
    event(res, {
      type: 'response.output_text.delta',
      output_index: index,
      content_index: 0,
      delta: reply.text,
    });
    event(res, {
      type: 'response.output_item.done',
      output_index: index,
      item: { ...item, status: 'completed', content },
    });
  }

  event(res, {
    type: 'response.completed',
    response: { id: 'resp_secret', status: 'completed', model: 'gpt-6-luna', usage: USAGE },
  });
  res.end();
};

const isTitle = (request: ResponsesRequest) =>
  !request.tools?.length &&
  ((request.instructions ?? '').includes('short title') ||
    JSON.stringify(request.input).includes('short title'));

const toolOutputOf = (request: ResponsesRequest) => {
  const last = request.input.at(-1);

  return last?.type === 'function_call_output' && typeof last.output === 'string'
    ? last.output
    : null;
};

const hello = (): Reply => ({ text: 'Hello there' });

export const fakeResponses = async (apiKey: string) => {
  const requests: ResponsesRequest[] = [];
  const listings: string[] = [];
  let script: (request: ResponsesRequest) => Reply = hello;

  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];

    req.on('data', (data: Buffer) => {
      chunks.push(data);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');

      if (req.headers.authorization !== `Bearer ${apiKey}`) {
        res.writeHead(401, { 'content-type': 'application/json' }).end('{"error":"no"}');

        return;
      }

      if (req.url?.endsWith('/models')) {
        listings.push(req.url);
        res.writeHead(200, { 'content-type': 'application/json' }).end('{"data":[]}');

        return;
      }

      const request = ResponsesRequest.parse(JSON.parse(raw));
      const titleCall = isTitle(request);
      const reply = titleCall ? { text: 'A title' } : script(request);

      if (!titleCall) requests.push(request);

      if ('status' in reply) {
        res
          .writeHead(reply.status, { 'content-type': 'application/json' })
          .end(JSON.stringify({ error: { message: reply.error, type: 'invalid_request_error' } }));

        return;
      }

      streamAnswer(res, reply);
    });
  }).listen(0);

  await once(server, 'listening');

  const address = server.address();

  if (!address || typeof address === 'string') throw new Error('not listening on a port');

  return {
    url: `http://127.0.0.1:${address.port}/v1`,
    requests,
    listings,
    lastToolOutput: () => {
      const last = requests.at(-1);

      return last ? (toolOutputOf(last) ?? '') : '';
    },
    script: (next: (request: ResponsesRequest) => Reply) => {
      script = next;
    },
    toolOutputOf,
    close: () => {
      server.closeAllConnections();

      return new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
};
