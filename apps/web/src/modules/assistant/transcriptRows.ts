import type { AssistantMessagePart } from '@erxes/core-contract';
import { type CardRow, cardRowOf } from './cardRows';
import { z } from 'zod';
import { memberSide } from './memberSide';
import {
  isAbortedToolResult,
  isHiddenTraceStep,
  isPlanTool,
  isTerminatingTool,
  planFromCall,
  type TurnOutcome,
  turnOutcomeOf,
  type TurnPlan,
} from './planState';
import { failureOf, RunFailure } from './runFailure';
import {
  type CallOutcomes,
  changesRecords,
  delegatedIn,
  type Step,
  stepOf,
  TextPart,
  type ToolCall,
  ToolResult,
} from './toolSteps';
import { asksForFix, asksForShorten, withFix } from './uiFix';
import { isSteer, waitingIn } from './waitingMessages';

export type { Step } from './toolSteps';

const Timestamp = z.number().optional();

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

const known = (parts: unknown[]) => parts.flatMap((part) => Content.safeParse(part).data ?? []);

/** A pi-ai assistant message: what the model said, thought and called, in order. */
const AssistantMessage = z.object({
  role: z.literal('assistant'),
  content: z.array(z.unknown()).transform(known),
  stopReason: z.string().optional(),
  timestamp: Timestamp,
});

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

export type TranscriptRow =
  | { kind: 'text'; key: string; text: string; streaming: boolean }
  | { kind: 'thinking'; key: string; text: string; streaming: boolean; at: number | null }
  | { kind: 'steps'; key: string; steps: Step[] }
  | CardRow;

/** The key of the member's message on its way to the server, which has given it no id yet. */
export const OUTGOING = 'outgoing';

/** A message on the member's side: theirs, or one a plugin posted there (`postedBy`). */
export type TranscriptMessage =
  | { role: 'user'; key: string; parts: AssistantMessagePart[]; postedBy: string | null }
  | {
      role: 'assistant';
      key: string;
      rows: TranscriptRow[];
      plan: TurnPlan | null;
      outcome: TurnOutcome;
      startedAt: number | null;
      endedAt: number | null;
      /** The entry of its latest model message, which the team chat's answer names. */
      entryId: string | null;
    };

/** What a conversation view needs to have; the server's `ConversationView` is one. */
export interface ViewLike {
  entries: readonly unknown[];
  docs: Readonly<Record<string, unknown>>;
}

interface ReplyPart {
  part: Content;
  key: string;
  streaming: boolean;
  at: number | null;
}

const rowOfCall = (
  call: ToolCall,
  outcomes: CallOutcomes,
  calledAt: number | null,
): { row: TranscriptRow | Step | null; step: Step } => {
  const step = stepOf(call, outcomes, calledAt);
  const card = cardRowOf(call.name, call.id, step.output);

  if (card) return { row: card, step };

  return { row: isHiddenTraceStep(step) ? null : step, step };
};

const isStep = (row: TranscriptRow | Step): row is Step => !('kind' in row);

const rowsAndPlanOf = (parts: ReplyPart[], outcomes: CallOutcomes, live: boolean) => {
  const rows: TranscriptRow[] = [];
  let thought: Extract<TranscriptRow, { kind: 'thinking' }> | undefined;
  let plan: TurnPlan | null = null;

  for (const { part, key, streaming, at } of parts) {
    let row: TranscriptRow | Step | null = null;

    if (part.type === 'toolCall') {
      const built = rowOfCall(part, outcomes, at);

      if (isPlanTool(part.name)) {
        const next = planFromCall(part, outcomes.results.get(part.id), built.step.output, live);

        if (next) plan = next;
      }

      row = built.row;
    } else if (part.type === 'text') {
      row = part.text.trim() ? { kind: 'text', key, text: part.text, streaming } : null;
    } else if (part.thinking.trim()) {
      row = { kind: 'thinking', key, text: part.thinking, streaming, at };
    }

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

  return { rows, plan };
};

interface ReplyMessage {
  id: string;
  content: Content[];
  streaming: boolean;
  at: number | null;
}

type AssistantItem = {
  role: 'assistant';
  key: string;
  messages: ReplyMessage[];
  /** How many messages it had when core asked for its interface again (`withFix`). */
  checkedAt: number | null;
  /** How many messages it had when core asked for a concise rewrite (`[Word limit]`). */
  replacedAt: number | null;
  endedAt: number | null;
  entryId: string | null;
  lastStopReason: string | undefined;
  lastModelRole: 'assistant' | 'toolResult' | null;
};

type Item =
  | {
      role: 'user';
      key: string;
      parts: AssistantMessagePart[];
      at: number | null;
      postedBy: string | null;
    }
  | AssistantItem;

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

  const reply = (): AssistantItem => {
    const last = items.at(-1);

    if (last?.role === 'assistant') return last;

    const next: AssistantItem = {
      role: 'assistant',
      key: `reply-${last?.key ?? 'start'}`,
      messages: [],
      checkedAt: null,
      replacedAt: null,
      endedAt: null,
      entryId: null,
      lastStopReason: undefined,
      lastModelRole: null,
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
        if (asksForFix(message)) reply().checkedAt = reply().messages.length;

        if (asksForShorten(message)) reply().replacedAt = reply().messages.length;

        const parsed = ModelMessage.safeParse(message).data;

        if (!parsed) continue;

        const current = reply();

        current.endedAt = later(current.endedAt, parsed.timestamp);
        current.lastModelRole = parsed.role;

        if (parsed.role === 'assistant') {
          answer = Number(entry.id);
          current.entryId = entry.id;
          current.lastStopReason = parsed.stopReason;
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

const callsIn = (content: Content[]): ToolCall[] =>
  content.filter(
    (part): part is Extract<Content, { type: 'toolCall' }> => part.type === 'toolCall',
  );

const outcomeOf = (
  item: AssistantItem,
  results: Map<string, ToolResult>,
  running: boolean,
  last: boolean,
  steered: boolean,
  runFailureReason: string | undefined,
): TurnOutcome => {
  const allCalls = item.messages.flatMap((message) => callsIn(message.content));
  const lastAssistant = item.messages.findLast((message) => !message.streaming);
  const lastCalls = lastAssistant ? callsIn(lastAssistant.content) : [];

  return turnOutcomeOf({
    running,
    last,
    runFailureReason,
    lastStopReason: item.lastStopReason,
    lastModelRole: item.lastModelRole,
    hasUnresolvedCalls: allCalls.some((call) => !results.has(call.id)),
    hasAbortedTool: allCalls.some((call) => {
      const result = results.get(call.id);

      return result ? isAbortedToolResult(result) : false;
    }),
    endedOnTool:
      steered ||
      lastCalls.some(
        (call) => isTerminatingTool(call.name) && results.get(call.id)?.isError === false,
      ),
  });
};

const changedRecords = (message: TranscriptMessage | undefined) =>
  message?.role === 'assistant' &&
  message.rows.some((row) => row.kind === 'steps' && row.steps.some(changesRecords));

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
  const outcomes = { results, delegated: delegatedIn(view.docs['pi.live']) };
  const failure = running ? undefined : live?.runFailure;

  let askedAt: number | null = null;

  const messages = items.flatMap((item, index): TranscriptMessage[] => {
    if (item.role === 'user') {
      askedAt = item.at;

      return [{ role: 'user', key: item.key, parts: item.parts, postedBy: item.postedBy }];
    }

    const next = items[index + 1];
    const last = next === undefined;
    const steered = next?.role === 'user' && isSteer(next.parts);
    const outcome = outcomeOf(item, results, running, last, steered, failure?.reason);

    const { rows, plan } = rowsAndPlanOf(
      replyParts(withFix(item.messages, item.checkedAt, item.replacedAt)),
      outcomes,
      outcome === 'running',
    );

    const { key, endedAt, entryId } = item;

    return rows.length || plan
      ? [{ role: 'assistant', key, rows, plan, outcome, startedAt: askedAt, endedAt, entryId }]
      : [];
  });

  const last = messages.at(-1);

  return {
    messages,
    waiting: waitingIn(view.docs),
    running,
    changed: changedRecords(last),
    answer: !running && !failure && last?.role === 'assistant' ? answer : undefined,
    failure: failure && failure.reason !== 'aborted' ? failureOf(failure) : null,
  };
};
