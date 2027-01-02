import type { Models } from '@earendil-works/pi-ai';
import {
  type CompactionSettings,
  DEFAULT_COMPACTION_POLICY,
  type ModelRef,
} from '@earendil-works/pi-durable';

const { reserveTokens, backgroundTokens } = DEFAULT_COMPACTION_POLICY;

/**
 * Every request sends the whole conversation again, so a long one costs more with each step. Past
 * this many tokens its older part is summarised, however large the model's window is.
 */
const COMPACT_AT = 128_000;

/**
 * When a conversation on `model` is summarised. It happens in the background, so nobody waits for
 * it and one large message still has the model's whole window.
 */
export const compactionFor = (models: Models, model: ModelRef | undefined): CompactionSettings => {
  const window = model && models.getModel(model.provider, model.modelId)?.contextWindow;

  return {
    backgroundTokens: Math.max(backgroundTokens, (window ?? 0) - reserveTokens - COMPACT_AT),
  };
};
