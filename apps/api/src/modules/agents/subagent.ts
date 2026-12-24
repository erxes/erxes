import type { Context } from '@earendil-works/chord/context';
import {
  configure,
  type ConversationId,
  defineDoc,
  ROOT_CONVERSATION_ID,
  type ToolExecutionApi,
  type ToolRegistration,
} from '@earendil-works/pi-durable';
import { z } from 'zod';
import { config } from '~/config';
import { workerGate } from '~/lib/workers';
import { refusal } from '~/modules/apiTools/results';
import { answerText } from './agent';
import { runFailureText } from './runs';
import { agentTool } from './tool';
import { WorkspaceDoc, workspaceDownloadPath } from './workspace/workspaceDoc';

export type SubagentModeState = {
  readOnly: boolean;
};

const SubagentModeDoc = defineDoc<SubagentModeState>({
  kind: 'erxes.subagent-mode',
  version: 1,
  scope: 'conversation',
  history: 'latest',
  fork: 'current',
  initial: () => ({ readOnly: false }),
  checkpointWhen: () => true,
});

export const isReadOnlyConversation = async (
  api: ToolExecutionApi,
  context: Context,
): Promise<boolean> =>
  Boolean((await api.snapshot(SubagentModeDoc, api.conversationId, context))?.readOnly);

const DEFAULT_SUBAGENT_TURNS = 12;

const MAX_SUBAGENT_TURNS = 25;

const SUBAGENT_ANSWER_MAX = 30_000;

const subagentGate = workerGate(4, 8);

const SubagentInput = z.object({
  title: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .describe('Short label for the delegated task, shown in the chat steps'),
  task: z
    .string()
    .trim()
    .min(1)
    .max(12_000)
    .describe(
      'Self-contained instructions for the subagent: include scope, IDs, workspace paths, and the expected output format',
    ),
  allowWrites: z
    .boolean()
    .optional()
    .describe(
      'Leave false (default) for read-only analysis and research. Set true only when the task needs to create or modify workspace records.',
    ),
  maxTurns: z
    .int()
    .min(1)
    .max(MAX_SUBAGENT_TURNS)
    .optional()
    .describe(`Maximum tool rounds (default ${DEFAULT_SUBAGENT_TURNS}, max ${MAX_SUBAGENT_TURNS})`),
});

const subagentInstructions = (allowWrites: boolean) =>
  [
    'You are running as a delegated subagent inside the parent conversation.',
    'Focus only on the assigned task. You share the thread workspace with the parent: write large results or spreadsheets there and reference their paths in your final reply.',
    allowWrites
      ? 'Workspace API writes are enabled for this task, strictly under the caller permissions.'
      : 'This delegation is read-only for workspace APIs: callApi and runCode reject mutating procedures. You may still read records, run analysis in runCode, and save outputs to the shared thread workspace.',
    'Return a concise, factual final answer grounded strictly in tool results.',
  ].join('\n\n');

/** The workspace files the child conversation wrote, each with the link the parent's reply gives. */
const filesWrittenBy = async (api: ToolExecutionApi, context: Context, childId: ConversationId) => {
  const doc = await api.snapshot(WorkspaceDoc, context);

  return Object.entries(doc?.files ?? {})
    .filter(([, entry]) => entry.writtenBy === childId)
    .map(([path, entry]) => ({ path, downloadPath: workspaceDownloadPath(entry.fileId) }))
    .toSorted((a, b) => a.path.localeCompare(b.path));
};

const ensureChildConversation = async (
  call: { api: ToolExecutionApi; context: Context },
  excludedTools: () => readonly ToolRegistration[],
  allowWrites: boolean,
  maxTurns: number | undefined,
) => {
  const effectiveMaxTurns = Math.min(
    maxTurns ?? DEFAULT_SUBAGENT_TURNS,
    config.agents.maxTurns ?? MAX_SUBAGENT_TURNS,
  );

  return call.api.commit(async (tx) => {
    const existing = (await tx.scanConversations({ ownerTaskId: call.api.taskId }, 1)).items[0];

    if (existing !== undefined) return existing.id;

    const created = await tx.createConversation({
      ownership: { kind: 'task', taskId: call.api.taskId },
    });

    await configure(tx, created.id, {
      tools: { remove: excludedTools() },
      instructions: subagentInstructions(allowWrites),
      maxTurns: effectiveMaxTurns,
    });

    const mode = await tx.doc(SubagentModeDoc, created.id);

    mode.readOnly = !allowWrites;

    return created.id;
  }, call.context);
};

interface Delegated {
  title: string;
  task: string;
  allowWrites: boolean;
  maxTurns: number | undefined;
}

/** Told of each sub-agent as its conversation starts to work and as it ends, however it ends. */
export interface SubagentObserver {
  onStart: (child: { conversationId: ConversationId; title: string }) => Promise<void>;
  onFinish: (child: { conversationId: ConversationId; status: 'done' | 'failed' }) => Promise<void>;
}

interface SubagentOptions {
  excludedTools: () => readonly ToolRegistration[];
  observer?: SubagentObserver;
}

const runInChild = async (
  childId: ConversationId,
  { title, task, allowWrites }: Delegated,
  call: { api: ToolExecutionApi; context: Context },
) => {
  const child = await call.api.conversation(childId, call.context);

  if (!child) return refusal('SUBAGENT_UNAVAILABLE', 'Could not open the delegated conversation');

  const submission = await child.submit(
    { type: 'input', content: task, requestId: `subagent:${call.api.taskId}` },
    call.context,
  );

  const settled = await submission.wait(call.context);
  const writtenFiles = await filesWrittenBy(call.api, call.context, childId);

  // The panel refreshes what is on screen after a task that could change records.
  const effects = {
    ...(writtenFiles.length ? { writtenFiles } : {}),
    ...(allowWrites ? { mayHaveChanged: true as const } : {}),
  };

  if (settled.status !== 'done' || settled.type !== 'input') {
    const reason = settled.status === 'unanswered' ? settled.reason : 'unknown';

    const message =
      settled.status === 'unanswered'
        ? runFailureText(settled.reason, settled.detail)
        : 'The delegated task ended without an answer';

    return {
      ok: false as const,
      code: 'SUBAGENT_FAILED',
      reason,
      message,
      conversationId: childId,
      ...effects,
    };
  }

  const entry = await call.api.commit((tx) => tx.entry(settled.answer), call.context);
  const answer = answerText(entry);

  return {
    ok: true as const,
    title,
    conversationId: childId,
    answer: answer.slice(0, SUBAGENT_ANSWER_MAX),
    ...(answer.length > SUBAGENT_ANSWER_MAX ? { truncated: true as const } : {}),
    ...effects,
  };
};

const runChild = async (
  delegated: Delegated,
  call: { api: ToolExecutionApi; context: Context },
  { excludedTools, observer }: SubagentOptions,
) => {
  const { title, allowWrites, maxTurns } = delegated;

  const conversationId = await ensureChildConversation(call, excludedTools, allowWrites, maxTurns);

  await observer?.onStart({ conversationId, title });

  let status: 'done' | 'failed' = 'failed';

  try {
    await call.api.details({ conversationId, title, allowWrites }, call.context);

    const result = await runInChild(conversationId, delegated, call);

    if (result.ok) status = 'done';

    return result;
  } finally {
    await observer?.onFinish({ conversationId, status });
  }
};

export const subagentTool = (options: SubagentOptions) =>
  agentTool({
    name: 'runSubagent',
    replay: 'safe',
    outputLimits: { maxBytes: 256 * 1024 },
    description:
      'Delegate a self-contained task to a subagent with its own context window, sharing this thread workspace. Useful for parallel independent research or heavy multi-step analysis whose intermediate tool output should stay out of the main conversation. Read-only for workspace APIs by default unless allowWrites is true. The result lists the files it saved (writtenFiles), each with the downloadPath to link in your reply.',
    input: SubagentInput,
    execute: async ({ title, task, allowWrites = false, maxTurns }, call) => {
      if (call.api.conversationId !== ROOT_CONVERSATION_ID) {
        return refusal('SUBAGENT_NESTING_DENIED', 'Subagents cannot start other subagents');
      }

      const signal = call.signal ?? new AbortController().signal;
      const granted = await subagentGate.acquire(signal);

      if (granted === 'full') {
        return refusal(
          'SUBAGENT_BUSY',
          'Too many delegated tasks are running; try again in a moment',
        );
      }

      if (granted === 'timed-out') {
        return refusal('ABORTED', 'The delegated task was stopped');
      }

      try {
        return await runChild({ title, task, allowWrites, maxTurns }, call, options);
      } finally {
        subagentGate.release();
      }
    },
  });
