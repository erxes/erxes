import { z } from 'zod';
import type { ChatRequest, Reply } from '../apps/api/src/__tests__/fakeModel';

const ToolCalls = z.object({
  tool_calls: z.array(
    z.object({ function: z.object({ name: z.string(), arguments: z.string() }) }),
  ),
});

const References = z.object({
  references: z.array(z.object({ ref: z.string(), label: z.string() })).default([]),
});

const REF = /\[\[ref:[\w-]+\]\]/g;

/** What an AI employee reads in team chat before the message it answers. */
const ANSWERING = 'The message to answer:\n';

const textsOf = (content: ChatRequest['messages'][number]['content']) =>
  typeof content === 'string' ? [content] : (content ?? []).map((part) => part.text ?? '');

const referencesIn = (text: string) => {
  try {
    return References.safeParse(JSON.parse(text)).data?.references ?? [];
  } catch {
    return [];
  }
};

const imagesIn = (content: ChatRequest['messages'][number]['content']) =>
  Array.isArray(content) ? content.filter((part) => part.type === 'image_url').length : 0;

/** What the fake model was asked last, and what the tools have answered since. */
export const turnOf = (request: ChatRequest) => {
  const start = request.messages.findLastIndex((message) => message.role === 'user');
  const texts = textsOf(request.messages[start]?.content ?? null);
  // In a shared chat a line that names the sender comes before the words.
  const [told = '', ...context] = texts[0]?.startsWith('[From: ') ? texts.slice(1) : texts;
  const asked = told.split(ANSWERING).at(-1) ?? told;
  const after = request.messages.slice(start + 1);

  const results = after
    .filter((message) => message.role === 'tool')
    .map((message) => textsOf(message.content).join(''));

  const calls = after
    .flatMap((message) => ToolCalls.safeParse(message).data?.tool_calls ?? [])
    .map((call) => call.function.name);

  const records = after
    .filter((message) => message.role === 'tool')
    .flatMap((message) => textsOf(message.content).flatMap(referencesIn));

  const seen = context.join('\n');

  return {
    asked,
    calls,
    records,
    results,
    seen,
    images: imagesIn(request.messages[start]?.content ?? null),
    refs: seen.match(REF) ?? [],
  };
};

export type Turn = ReturnType<typeof turnOf>;

export const addCustomer = (name: string, { calls }: Turn): Reply =>
  calls.length === 0
    ? {
        reasoning: 'The member wants a new customer, so I will create it.',
        tool: 'callApi',
        input: { procedure: 'customers.create', input: { firstName: name } },
      }
    : { text: `Added ${name} as a customer.` };

const DELETES = /^Delete the customer tag (.+)$/;

const Tags = z.object({
  result: z.object({ data: z.array(z.object({ id: z.string(), name: z.string() })) }),
});

/** Deletes a tag, which the member approves first, and hears what they decided. */
export const deleteTag = ({ asked, calls, results }: Turn): Reply | null => {
  const name = DELETES.exec(asked)?.[1];

  if (!name) return /^(Approved|Declined): /.test(asked) ? { text: 'Thanks, noted.' } : null;

  const listed = Tags.safeParse(JSON.parse(results[0] ?? 'null')).data?.result.data;
  const id = listed?.find((tag) => tag.name === name)?.id;

  if (calls.length === 0)
    return {
      tool: 'callApi',
      input: { procedure: 'tags.list', input: { type: 'customer', search: name } },
    };

  return calls.length === 1
    ? {
        tool: 'callApi',
        input: { procedure: 'tags.remove', input: { id }, title: `Delete the tag ${name}` },
      }
    : { text: 'It waits for you.' };
};
