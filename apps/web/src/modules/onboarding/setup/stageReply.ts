import type { TranscriptMessage, TranscriptRow } from '~/modules/assistant/transcriptRows';
import { hasUi } from '~/modules/assistant/ui/blocks';

export type AssistantMessage = Extract<TranscriptMessage, { role: 'assistant' }>;

type TextRow = Extract<TranscriptRow, { kind: 'text' }>;

const ASK =
  /^\s*[\w-]+\s*=\s*(Ask|ChoicePicker|TextField|FileDrop|CheckBox|DateTimeInput|MemberPicker|RecordPicker)\(/m;

const PLAN = /^\s*[\w-]+\s*=\s*Plan\(/m;

export const textRows = (message: AssistantMessage) =>
  message.rows.filter((row): row is TextRow => row.kind === 'text');

export const uiRows = (message: AssistantMessage) =>
  textRows(message).filter((row) => hasUi(row.text));

export const asks = (message: AssistantMessage | null) =>
  message !== null && uiRows(message).some((row) => ASK.test(row.text));

const plans = (message: AssistantMessage) => uiRows(message).some((row) => PLAN.test(row.text));

export const latestReply = (messages: readonly TranscriptMessage[]) => {
  const last = messages.at(-1);

  return last?.role === 'assistant' ? last : null;
};

export const planSource = (messages: readonly TranscriptMessage[]) =>
  messages.findLast(
    (message): message is AssistantMessage => message.role === 'assistant' && plans(message),
  ) ?? null;
