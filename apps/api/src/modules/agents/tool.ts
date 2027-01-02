import { BACKGROUND_CONTEXT, type Context } from '@earendil-works/chord/context';
import {
  defineTool,
  type EntryRecord,
  LiveDoc,
  ROOT_CONVERSATION_ID,
  type ToolExecutionApi,
} from '@earendil-works/pi-durable';
import { z } from 'zod';

export interface AgentToolCall {
  callId: string;
  api: ToolExecutionApi;
  context: Context;
  /** The messages the agent answers now; in a subagent, those its own run was started for. */
  runInputs: () => Promise<(EntryRecord | undefined)[]>;
  signal: AbortSignal | undefined;
}

interface AgentToolSpec<Input extends z.ZodObject> {
  name: string;
  description: string;
  input: Input;
  replay?: 'safe' | 'unsafe';
  outputLimits?: { maxBytes?: number; maxLines?: number };
  /** `callId` names this call in its conversation: the same after a restart, so work keyed by it runs once. */
  execute: (input: z.output<Input>, call: AgentToolCall) => unknown;
  /** End the run after this call: the member answers it with their next message. */
  terminate?: boolean;
}

const runInputs = async (api: ToolExecutionApi) => {
  const live = await api.snapshot(LiveDoc, ROOT_CONVERSATION_ID, BACKGROUND_CONTEXT);
  const inputs = live?.run?.inputs ?? [];

  return api.commit(async (tx) => {
    const placed = await Promise.all(inputs.map((id) => tx.submission(id)));

    return Promise.all(
      placed.map(async (input) => (input?.entry === undefined ? undefined : tx.entry(input.entry))),
    );
  }, BACKGROUND_CONTEXT);
};

/** A tool whose arguments a zod schema checks; the model reads its result as JSON. */
export const agentTool = <Input extends z.ZodObject>(spec: AgentToolSpec<Input>) =>
  defineTool({
    name: spec.name,
    description: spec.description,
    parameters: z.toJSONSchema(spec.input, { io: 'input' }),
    ...(spec.replay ? { replay: spec.replay } : {}),
    ...(spec.outputLimits ? { outputLimits: spec.outputLimits } : {}),
    execute: async (args, api, context) => {
      const result: unknown = await spec.execute(spec.input.parse(args), {
        callId: api.callId,
        api,
        context,
        runInputs: () => runInputs(api),
        signal: context.abortSignal,
      });

      return {
        output: [{ type: 'text', text: JSON.stringify(result) ?? 'null' }],
        ...(spec.terminate ? { control: { terminate: true } } : {}),
      };
    },
  });
