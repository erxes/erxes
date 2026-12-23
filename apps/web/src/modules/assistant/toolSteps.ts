import { jsonOf } from 'erxes-ui';
import { z } from 'zod';
import { stepFields } from './stepFields';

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

/** The sub-agent's conversation, in what `runSubagent` answers and in what it tells as it works. */
const Delegated = z.object({ conversationId: z.number().int() });

const LiveTools = z.object({
  tools: z.array(z.object({ callId: z.string(), details: z.unknown().optional() })),
});

export const TextPart = z.object({ type: z.literal('text'), text: z.string() });

export interface ToolCall {
  id: string;
  name: string;
  arguments?: unknown;
}

export const ToolResult = z.object({
  role: z.literal('toolResult'),
  toolCallId: z.string(),
  content: z.array(z.looseObject({ type: z.string() })),
  isError: z.boolean(),
  timestamp: z.number().optional(),
});

export type ToolResult = z.infer<typeof ToolResult>;

/** What came of the calls: each one's result, and of those still running the sub-agent's chat. */
export interface CallOutcomes {
  results: Map<string, ToolResult>;
  delegated: Map<string, number>;
}

type StepStatus = 'running' | 'done' | 'failed';

export interface Step {
  key: string;
  tool: string;
  name: string;
  title: string | null;
  query: string | null;
  url: string | null;
  mcp: { slug: string; tool: string } | null;
  /** The conversation of the sub-agent a `runSubagent` call started, once it has one. */
  conversationId: number | null;
  status: StepStatus;
  input: unknown;
  output: unknown;
  error: string | null;
  at: number | null;
}

/** The sub-agents the calls of the run going on now started, by call, from its `pi.live`. */
export const delegatedIn = (live: unknown) =>
  new Map(
    (LiveTools.safeParse(live).data?.tools ?? []).flatMap(({ callId, details }) => {
      const started = Delegated.safeParse(details).data;

      return started ? [[callId, started.conversationId] as const] : [];
    }),
  );

const ChangedRecords = z.object({ changed: z.literal(true) });

/** A delegated task that was allowed to change records, whether or not it did. */
const DelegatedChanges = z.object({ mayHaveChanged: z.literal(true) });

/** Each may hire an AI employee, change its workflows or have it change records. */
const TEAM_TOOLS = new Set(['scheduleTask', 'manageMyWorkflows', 'delegateTask']);

const Succeeded = z.object({ ok: z.literal(true) });

export const changesRecords = ({ tool, output }: Step) =>
  (tool === 'callApi' && ChangedRecords.safeParse(output).success) ||
  (tool === 'runSubagent' && DelegatedChanges.safeParse(output).success) ||
  (TEAM_TOOLS.has(tool) && Succeeded.safeParse(output).success);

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

const conversationOf = (call: ToolCall, output: unknown, delegated: CallOutcomes['delegated']) =>
  call.name === 'runSubagent'
    ? (Delegated.safeParse(output).data?.conversationId ?? delegated.get(call.id) ?? null)
    : null;

export const stepOf = (
  call: ToolCall,
  { results, delegated }: CallOutcomes,
  calledAt: number | null,
): Step => {
  const tool = call.name;
  const result = results.get(call.id);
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
    conversationId: conversationOf(call, output, delegated),
    status: statusOf(result, output),
    input: api?.input ?? call.arguments,
    output: result?.isError ? null : output,
    error: errorOf(result, output),
    at: result?.timestamp ?? calledAt,
  };
};
