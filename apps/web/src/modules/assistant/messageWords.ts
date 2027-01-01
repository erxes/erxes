import type { AssistantMessagePart } from '@erxes/core-contract';
import { TextPart } from './toolSteps';
import type { TranscriptRow } from './transcriptRows';
import { withoutUi } from './ui/blocks';

/** What a member wrote in a message. */
export const userText = (parts: AssistantMessagePart[]) =>
  parts
    .flatMap((part) => TextPart.safeParse(part).data?.text ?? [])
    .join('\n\n')
    .trim();

/** What a reply says, without the interfaces it draws. */
export const replyText = (rows: TranscriptRow[]) =>
  rows
    .flatMap((row) => (row.kind === 'text' ? [withoutUi(row.text)] : []))
    .filter(Boolean)
    .join('\n\n')
    .trim();
