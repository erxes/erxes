import { htmlErrorMessage, outOfAiCredits } from '@erxes/core-contract';
import { z } from 'zod';

/** `pi.live`'s `runFailure`: why the last run ended without an answer. */
export const RunFailure = z.object({ reason: z.string(), detail: z.string().optional() });

type RunFailure = z.infer<typeof RunFailure>;

/** What the panel says about a run that ended without an answer; `turn_limit`'s detail is `N turns`. */
const failureText = ({ reason, detail }: RunFailure) => {
  if (reason === 'turn_limit') {
    return `Stopped after ${detail ?? 'too many turns'}, the most one reply may take. Send a message to go on.`;
  }

  return (detail ? htmlErrorMessage(detail) : null) ?? detail ?? reason;
};

export type TranscriptFailure =
  | { kind: 'credits'; buyUrl: string | null }
  | { kind: 'error'; message: string };

export const failureOf = (failure: RunFailure): TranscriptFailure => {
  const credits = failure.reason === 'model_error' ? outOfAiCredits(failure.detail ?? '') : null;

  return credits
    ? { kind: 'credits', ...credits }
    : { kind: 'error', message: failureText(failure) };
};
