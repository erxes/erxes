import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import {
  type AgentChange,
  AgentDoc,
  configure,
  type Harness,
  type InputSubmissionDraft,
} from '@earendil-works/pi-durable';
import { config } from '~/config';
import { fail } from '~/http/errors';
import { fixedWindow } from '~/http/rateLimit';
import type { Agent, AgentScope } from './agent';
import { runEntries, shownBlocks } from './blocks';
import { compactionFor } from './compaction';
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

type Root = Awaited<ReturnType<Harness['root']>>;

/**
 * Opens the root conversation for a run, counted (`countRun`), applies `change` and its model's
 * compaction to its agent, and hands it to `use` while the Harness is open. Rejects with
 * `StorageBusy` while another server runs the conversation.
 */
const inRoot = async <T>(
  agent: Agent,
  scope: AgentScope,
  change: AgentChange | undefined,
  use: (root: Root) => Promise<T>,
) => {
  await countRun(scope.orgId);

  return withHarness(agent, scope, async (harness, models) => {
    const root = await harness.root(BACKGROUND_CONTEXT);

    await harness.commit(async (tx) => {
      const model = change?.model ?? (await tx.doc(AgentDoc, root.id)).model;

      await configure(tx, root.id, { ...change, compaction: compactionFor(models, model) });
    }, BACKGROUND_CONTEXT);

    return use(root);
  });
};

/** Starts a run in the root conversation by submitting `input`; see `inRoot`. */
export const startRun = (
  agent: Agent,
  scope: AgentScope,
  input: InputSubmissionDraft,
  change?: AgentChange,
) => inRoot(agent, scope, change, (root) => root.submit(input, BACKGROUND_CONTEXT));

/**
 * Sends `input` to the root conversation (`inRoot`) and waits for the answer, with the model
 * that gave it, why it handed off and the run's entries; 502 `AGENT_RUN_FAILED` says why it
 * gave none.
 */
export const askAgentRun = (
  agent: Agent,
  scope: AgentScope,
  input: InputSubmissionDraft,
  change?: AgentChange,
) =>
  inRoot(agent, scope, change, async (root) => {
    const submission = await root.submit(input, BACKGROUND_CONTEXT);
    const settled = await submission.wait(BACKGROUND_CONTEXT);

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
    };
  });

/** `askAgentRun`'s answer, with what the agent showed, the model and why it handed off. */
export const askAgent = (
  agent: Agent,
  scope: AgentScope,
  input: InputSubmissionDraft,
  change?: AgentChange,
) => askAgentRun(agent, scope, input, change).then(({ reply }) => reply);
