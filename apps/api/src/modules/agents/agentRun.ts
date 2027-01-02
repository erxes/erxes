import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import {
  type AgentChange,
  type Harness,
  type InputSubmissionDraft,
  ROOT_CONVERSATION_ID,
  type SubmissionId,
} from '@earendil-works/pi-durable';
import { config } from '~/config';
import { fail } from '~/http/errors';
import { fixedWindow } from '~/http/rateLimit';
import type { Agent, AgentScope } from './agent';
import { runEntries, shownBlocks } from './blocks';
import { withHarness } from './host';
import { handOffOf, modelOf, replyOf, runFailureText } from './runs';

let runCount: ReturnType<typeof fixedWindow> | undefined;

/** Counts a run against the organisation's runs a minute across every server; 429 past the limit. */
const countRun = async (orgId: string) => {
  runCount ??= fixedWindow({ windowSeconds: 60, max: config.agents.runsPerMinute });

  const retryAfter = await runCount(`agent-runs:${orgId}`);

  if (retryAfter !== null) {
    throw fail(
      'TOO_MANY_REQUESTS',
      `The organisation started too many agent runs: try again in ${retryAfter} seconds`,
    );
  }
};

const stopped = new WeakSet();

/** Someone stopped the run: it has no answer, and nobody waits to hear why (`wasStopped`). */
const runStopped = () => {
  const error = fail('AGENT_RUN_FAILED', 'It was stopped.');

  stopped.add(error);

  return error;
};

export const wasStopped = (error: unknown) => error instanceof Error && stopped.has(error);

type Root = Awaited<ReturnType<Harness['root']>>;

/**
 * Opens the root conversation for a run, counted (`countRun`), applies `change` to its agent
 * and hands it to `use` while the Harness is open. Rejects with `StorageBusy` while another
 * server runs the conversation.
 */
const inRoot = async <T>(
  agent: Agent,
  scope: AgentScope,
  change: AgentChange | undefined,
  use: (root: Root) => Promise<T>,
) =>
  withHarness(agent, scope, async (harness) => {
    await countRun(scope.orgId);

    const root = await harness.root(BACKGROUND_CONTEXT);

    if (change) await root.configure(change, BACKGROUND_CONTEXT);

    return use(root);
  });

/** Starts a run in the root conversation by submitting `input`; see `inRoot`. */
export const startRun = (
  agent: Agent,
  scope: AgentScope,
  input: InputSubmissionDraft,
  change?: AgentChange,
) => inRoot(agent, scope, change, (root) => root.submit(input, BACKGROUND_CONTEXT));

/** Takes back an input that waits for the root conversation's run; false once the run read it. */
export const withdrawInput = (agent: Agent, scope: AgentScope, id: SubmissionId) =>
  withHarness(agent, scope, async (harness) => {
    const submission = await harness.submission(id, BACKGROUND_CONTEXT);
    const record = await submission?.status(BACKGROUND_CONTEXT);

    if (!submission || record?.conversationId !== ROOT_CONVERSATION_ID) return false;

    return (await submission.abort(BACKGROUND_CONTEXT)) === 'aborted';
  });

/**
 * Sends `input` to the root conversation (`inRoot`) and waits for the answer, with the model
 * that gave it, why it handed off and the run's entries; 502 `AGENT_RUN_FAILED` says why it
 * gave none. Nothing is sent once `isStopped`.
 */
export const askAgentRun = (
  agent: Agent,
  scope: AgentScope,
  input: InputSubmissionDraft,
  change?: AgentChange,
  isStopped?: () => Promise<boolean>,
) =>
  inRoot(agent, scope, change, async (root) => {
    if (await isStopped?.()) throw runStopped();

    const submission = await root.submit(input, BACKGROUND_CONTEXT);
    const settled = await submission.wait(BACKGROUND_CONTEXT);

    if (settled.status !== 'done' && settled.reason === 'aborted') throw runStopped();

    if (settled.status !== 'done')
      throw fail('AGENT_RUN_FAILED', runFailureText(settled.reason, settled.detail));

    const first = settled.type === 'input' ? settled.entry : undefined;
    const run = first === undefined ? [] : await runEntries(root, first, settled.answer);

    const answer = settled.type === 'input' ? replyOf(run, settled.answer) : '';

    if (!answer) {
      throw fail('AGENT_RUN_FAILED', 'It ended its turn without a word to the customer.');
    }

    return {
      reply: {
        answer,
        blocks: shownBlocks(run),
        model: modelOf(run) ?? '',
        handedOff: handOffOf(run)?.reason ?? null,
      },
      run,
      /** The entry that answered; messages that joined one reply share it. */
      answeredBy: settled.type === 'input' ? settled.answer : null,
    };
  });

/** `askAgentRun`'s answer, with what the agent showed, the model and why it handed off. */
export const askAgent = (
  agent: Agent,
  scope: AgentScope,
  input: InputSubmissionDraft,
  change?: AgentChange,
) => askAgentRun(agent, scope, input, change).then(({ reply }) => reply);
