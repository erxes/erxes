import { configure, section } from '@earendil-works/pi-durable';
import type { AssistantProvider, AssistantThinkingLevel } from '@erxes/core-contract';
import { ASSISTANT_THINKING_LEVELS } from '@erxes/core-db/assistantEnums';
import { z } from 'zod';
import { agentTool } from '~/modules/agents/tool';
import { modelThinking } from './modelThinking';

type ThinkingMode = 'chat' | 'autonomous';

const rank = (level: AssistantThinkingLevel) => ASSISTANT_THINKING_LEVELS.indexOf(level);

/** Thinking capability of a provider's model, normalized to `{ kind, levels }`. */
const supportedThinking = (provider: AssistantProvider, modelId: string) =>
  modelThinking(provider, modelId) ?? { kind: 'none' as const, levels: [] };

/** Nearest supported level to `wanted`, breaking ties toward the higher effort. */
export const resolveThinkingLevel = (
  levels: readonly AssistantThinkingLevel[],
  wanted: AssistantThinkingLevel,
): AssistantThinkingLevel => {
  if (!levels.length) return 'off';

  if (levels.includes(wanted)) return wanted;

  return levels.reduce((best, candidate) => {
    const distance = Math.abs(rank(candidate) - rank(wanted));
    const bestDistance = Math.abs(rank(best) - rank(wanted));

    return distance < bestDistance || (distance === bestDistance && rank(candidate) > rank(best))
      ? candidate
      : best;
  });
};

/**
 * Baseline effort for the first LLM call of a run before the agent adjusts it itself.
 * Interactive chats start light and responsive; autonomous runs start at medium reasoning.
 */
export const initialThinkingLevel = (
  provider: AssistantProvider,
  modelId: string,
  mode: ThinkingMode,
): AssistantThinkingLevel => {
  const { kind, levels } = supportedThinking(provider, modelId);

  if (!levels.length) return 'off';

  if (kind === 'toggle')
    return mode === 'autonomous' ? resolveThinkingLevel(levels, 'high') : 'off';

  if (mode === 'autonomous') return resolveThinkingLevel(levels, 'medium');

  if (levels.includes('low')) return 'low';

  return levels.find((level) => level !== 'off') ?? 'off';
};

const SetThinkingInput = z.object({
  level: z
    .enum(ASSISTANT_THINKING_LEVELS)
    .describe(
      'Desired effort for the next reasoning step: off, minimal, low, medium, high, xhigh, or max.',
    ),
  reason: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .optional()
    .describe('Optional short note on why this task needs that effort.'),
});

/** Lets the agent raise or lower its own thinking effort for the next LLM step of the run. */
export const setThinkingTool = agentTool({
  name: 'setThinking',
  description:
    'Adjust your own thinking effort for subsequent steps in this turn. Raise it for complex planning, analysis, debugging, or calculations (call it alongside your first tool calls to avoid extra round trips); lower it when the remaining work is straightforward.',
  input: SetThinkingInput,
  replay: 'safe',
  execute: async ({ level }, { api, context }) => {
    const current = await api.agent(context);

    const { levels } = current.model
      ? supportedThinking(current.model.provider, current.model.modelId)
      : { levels: [] };

    if (levels.length <= 1) {
      return {
        ok: true as const,
        applied: current.thinkingLevel,
        changeable: false as const,
      };
    }

    const applied = resolveThinkingLevel(levels, level);

    await api.commit(
      (tx) => configure(tx, api.conversationId, { thinkingLevel: applied }),
      context,
    );

    return {
      ok: true as const,
      applied,
      ...(applied !== level ? { requested: level } : {}),
      available: levels,
    };
  },
});

/** Dynamic prompt section telling the agent its active effort and available levels when adjustable. */
export const thinkingSection = section(
  'thinking',
  ({ agent }) => {
    if (!agent.model) return undefined;

    const { levels } = supportedThinking(agent.model.provider, agent.model.modelId);

    if (levels.length <= 1) return undefined;

    return `Thinking effort is currently "${agent.thinkingLevel}" (available: ${levels.join(', ')}). You choose your own thinking effort with setThinking to match the task—members do not set it. Raise it (such as medium or high) for multi-step analysis, planning, debugging, calculations, or tricky decisions—call setThinking alongside your first tool calls so it adds no extra round trip—and lower it when the remaining work is straightforward.`;
  },
  { tag: false },
);
