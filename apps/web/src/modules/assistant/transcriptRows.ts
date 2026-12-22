import type { AssistantMessagePart } from '@erxes/core-contract';
import { type CardRow, cardRowOf } from './cardRows';
import { z } from 'zod';
import { jsonOf } from 'erxes-ui';
import { memberSide } from './memberSide';
import { failureOf, RunFailure } from './runFailure';
import { stepFields } from './stepFields';
import { withoutUi } from './ui/blocks';

const Timestamp = z.number().optional();

const Titled = z.object({
  title: z
    .string()
    .transform((title) => title.slice(0, 120))
    .optional(),
});

const CallApiInput = Titled.extend({
  procedure: z.string(),
  input: z.record(z.string(), z.unknown()).optional(),
});

const TITLED_TOOLS = new Set(['callApi', 'runCode', 'runSubagent']);

const NamedInput = z.object({ name: z.string() });

const KeyedInput = z.object({ key: z.string() });

const NAMED_TOOLS = new Set(['loadSkill', 'saveSkill', 'removeSkill']);

const KEYED_TOOLS = new Set(['remember', 'forget']);

const Refusal = z.object({ ok: z.literal(false), message: z.string() });

const ChangedRecords = z.object({ changed: z.literal(true) });

/** A delegated task that was allowed to change records, whether or not it did. */
const DelegatedChanges = z.object({ mayHaveChanged: z.literal(true) });

const TextPart = z.object({ type: z.literal('text'), text: z.string() });

const Content = z.discriminatedUnion('type', [
  TextPart,
  z.object({ type: z.literal('thinking'), thinking: z.string() }),
  z.object({
    type: z.literal('toolCall'),
    id: z.string(),
    name: z.string(),
    arguments: z.unknown(),
  }),
]);

type Content = z.infer<typeof Content>;

type ToolCall = Extract<Content, { type: 'toolCall' }>;

const known = (parts: unknown[]) => parts.flatMap((part) => Content.safeParse(part).data ?? []);

/** A pi-ai assistant message: what the model said, thought and called, in order. */
const AssistantMessage = z.object({
  role: z.literal('assistant'),
  content: z.array(z.unknown()).transform(known),
  timestamp: Timestamp,
});

const ToolResult = z.object({
  role: z.literal('toolResult'),
  toolCallId: z.string(),
  content: z.array(z.looseObject({ type: z.string() })),
  isError: z.boolean(),
  timestamp: Timestamp,
});

type ToolResult = z.infer<typeof ToolResult>;

const ModelMessage = z.discriminatedUnion('role', [AssistantMessage, ToolResult]);

const Entry = z.object({
  id: z.number().transform(String),
  kind: z.string(),
  model: z.array(z.unknown()).optional(),
  data: z.unknown().optional(),
});

/** `pi.live`: `run` while a reply is being written, and the message the model streams now. */
const Live = z.object({
  run: z.looseObject({}).optional(),
  generation: z.object({ message: z.unknown().optional() }).optional(),
  runFailure: RunFailure.optional(),
});

type StepStatus = 'running' | 'done' | 'failed';

export interface Step {
  key: string;
  tool: string;
  name: string;
  title: string | null;
  query: string | null;
  url: string | null;
  mcp: { slug: string; tool: string } | null;
  status: StepStatus;
  input: unknown;
  output: unknown;
  error: string | null;
  at: number | null;
}

export type TranscriptRow =
  | { kind: 'text'; key: string; text: string; streaming: boolean }
  | { kind: 'thinking'; key: string; text: string; streaming: boolean; at: number | null }
  | { kind: 'steps'; key: string; steps: Step[] }
  | CardRow;

/** A message on the member's side: theirs, or one a plugin posted there (`postedBy`). */
export type TranscriptMessage =
  | { role: 'user'; key: string; parts: AssistantMessagePart[]; postedBy: string | null }
  | {
      role: 'assistant';
      key: string;
      rows: TranscriptRow[];
      startedAt: number | null;
      endedAt: number | null;
    };

/** What a conversation view needs to have; the server's `ConversationView` is one. */
export interface ViewLike {
  entries: readonly unknown[];
  docs: Readonly<Record<string, unknown>>;
}

const json = jsonOf(z.json()).catch(({ value }) => String(value));

const resultText = (result: ToolResult) =>
  result.content.flatMap((part) => TextPart.safeParse(part).data?.text ?? []).join('\n');

const statusOf = (result: ToolResult | undefined, output: unknown): StepStatus => {
  if (!result) return 'running';

  return result.isError || Refusal.safeParse(output).success ? 'failed' : 'done';
};

const errorOf = (result: ToolResult | undefined, output: unknown) => {
  const refused = Refusal.safeParse(output).data?.message;

  if (refused) return refused;

  return result?.isError ? resultText(result) : null;
};

const stepOf = (call: ToolCall, result: ToolResult | undefined, calledAt: number | null): Step => {
  const tool = call.name;
  const api = tool === 'callApi' ? CallApiInput.safeParse(call.arguments).data : undefined;
  const titled = TITLED_TOOLS.has(tool) ? Titled.safeParse(call.arguments).data : undefined;
  const named = NAMED_TOOLS.has(tool) ? NamedInput.safeParse(call.arguments).data : undefined;
  const keyed = KEYED_TOOLS.has(tool) ? KeyedInput.safeParse(call.arguments).data : undefined;
  const output = result ? json.parse(resultText(result)) : null;

  return {
    key: call.id,
    tool,
    name: api?.procedure ?? named?.name ?? keyed?.key ?? tool,
    title: titled?.title || null,
    ...stepFields(tool, call.arguments, output, api?.procedure),
    status: statusOf(result, output),
    input: api?.input ?? call.arguments,
    output: result?.isError ? null : output,
    error: errorOf(result, output),
    at: result?.timestamp ?? calledAt,
  };
};

interface ReplyPart {
  part: Content;
  key: string;
  streaming: boolean;
  at: number | null;
}

type Results = Map<string, ToolResult>;

const rowOfCall = (
  call: ToolCall,
  results: Results,
  calledAt: number | null,
): TranscriptRow | Step => {
  const step = stepOf(call, results.get(call.id), calledAt);

  return cardRowOf(call.name, call.id, step.output) ?? step;
};

const rowOf = (
  { part, key, streaming, at }: ReplyPart,
  results: Results,
): TranscriptRow | Step | null => {
  if (part.type === 'toolCall') return rowOfCall(part, results, at);

  if (part.type === 'text') {
    return part.text.trim() ? { kind: 'text', key, text: part.text, streaming } : null;
  }

  return part.thinking.trim()
    ? { kind: 'thinking', key, text: part.thinking, streaming, at }
    : null;
};

const isStep = (row: TranscriptRow | Step): row is Step => !('kind' in row);

const rowsOf = (parts: ReplyPart[], results: Results) => {
  const rows: TranscriptRow[] = [];
  let thought: Extract<TranscriptRow, { kind: 'thinking' }> | undefined;

  for (const part of parts) {
    const row = rowOf(part, results);

    if (!row) continue;

    if (!isStep(row) && row.kind === 'thinking' && thought) {
      thought.text = `${thought.text}\n\n${row.text}`;
      thought.streaming = row.streaming;

      continue;
    }

    if (!isStep(row) && row.kind === 'thinking') thought = row;

    const last = rows.at(-1);

    if (!isStep(row)) rows.push(row);
    else if (last?.kind === 'steps') last.steps.push(row);
    else rows.push({ kind: 'steps', key: `steps-${row.key}`, steps: [row] });
  }

  return rows;
};

interface ReplyMessage {
  id: string;
  content: Content[];
  streaming: boolean;
  at: number | null;
}

type Item =
  | {
      role: 'user';
      key: string;
      parts: AssistantMessagePart[];
      at: number | null;
      postedBy: string | null;
    }
  | { role: 'assistant'; key: string; messages: ReplyMessage[]; endedAt: number | null };

const replyParts = (messages: ReplyMessage[]) =>
  messages.flatMap(({ id, content, streaming, at }) =>
    content.map((part, index) => ({
      part,
      at,
      streaming: streaming && index === content.length - 1,
      key: `${id}-${index}`,
    })),
  );

const later = (current: number | null, next: number | undefined) =>
  next === undefined ? current : Math.max(current ?? next, next);

const itemsOf = (view: ViewLike, streamed: Content[] | undefined) => {
  const items: Item[] = [];
  const results = new Map<string, ToolResult>();
  let answer: number | undefined;

  const reply = () => {
    const last = items.at(-1);

    if (last?.role === 'assistant') return last;

    const next: Item = {
      role: 'assistant',
      key: `reply-${last?.key ?? 'start'}`,
      messages: [],
      endedAt: null,
    };

    items.push(next);

    return next;
  };

  for (const raw of view.entries) {
    const entry = Entry.safeParse(raw).data;
    const side = entry ? memberSide(entry) : null;

    if (entry && side) {
      items.push({ role: 'user', key: entry.id, ...side });
    } else if (entry) {
      for (const [index, message] of (entry.model ?? []).entries()) {
        const parsed = ModelMessage.safeParse(message).data;

        if (!parsed) continue;

        const current = reply();

        current.endedAt = later(current.endedAt, parsed.timestamp);

        if (parsed.role === 'assistant') {
          answer = Number(entry.id);
          current.messages.push({
            id: `${entry.id}.${index}`,
            content: parsed.content,
            streaming: false,
            at: parsed.timestamp ?? null,
          });
        } else {
          results.set(parsed.toolCallId, parsed);
        }
      }
    }
  }

  if (streamed) reply().messages.push({ id: 'live', content: streamed, streaming: true, at: null });

  return { items, results, answer };
};

const changedRecords = (message: TranscriptMessage | undefined) =>
  message?.role === 'assistant' &&
  message.rows.some(
    (row) =>
      row.kind === 'steps' &&
      row.steps.some(
        (step) =>
          (step.tool === 'callApi' && ChangedRecords.safeParse(step.output).success) ||
          (step.tool === 'runSubagent' && DelegatedChanges.safeParse(step.output).success),
      ),
  );

/**
 * A conversation view as the panel draws it: the member's messages, and one reply for each run of
 * assistant and tool messages between them, with the message being streamed now at the end. A
 * reply with nothing to show is left out.
 */
export const transcriptOf = (view: ViewLike) => {
  const live = Live.safeParse(view.docs['pi.live'] ?? {}).data;
  const running = live?.run !== undefined;

  const streamed = running
    ? AssistantMessage.safeParse(live?.generation?.message).data?.content
    : undefined;

  const { items, results, answer } = itemsOf(view, streamed);

  let askedAt: number | null = null;

  const messages = items.flatMap((item): TranscriptMessage[] => {
    if (item.role === 'user') {
      askedAt = item.at;

      return [{ role: 'user', key: item.key, parts: item.parts, postedBy: item.postedBy }];
    }

    const rows = rowsOf(replyParts(item.messages), results);
    const { key, endedAt } = item;

    return rows.length ? [{ role: 'assistant', key, rows, startedAt: askedAt, endedAt }] : [];
  });

  const last = messages.at(-1);
  const failure = running ? undefined : live?.runFailure;

  return {
    messages,
    running,
    changed: changedRecords(last),
    answer: !running && !failure && last?.role === 'assistant' ? answer : undefined,
    failure: failure && failure.reason !== 'aborted' ? failureOf(failure) : null,
  };
};

export const userText = (parts: AssistantMessagePart[]) =>
  parts
    .flatMap((part) => TextPart.safeParse(part).data?.text ?? [])
    .join('\n\n')
    .trim();

export const replyText = (rows: TranscriptRow[]) =>
  rows
    .flatMap((row) => (row.kind === 'text' ? [withoutUi(row.text)] : []))
    .filter(Boolean)
    .join('\n\n')
    .trim();
