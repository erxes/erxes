import type { AssistantMention } from '@erxes/core-contract';
import { segmentsOf } from './mentionSegments';
import { RecordChip } from './RecordChip';

export const MessageText = ({ text, mentions }: { text: string; mentions: AssistantMention[] }) => (
  <>
    {segmentsOf(text, mentions).map((segment) =>
      'mention' in segment ? (
        <RecordChip
          key={segment.at}
          type={segment.mention.type}
          id={segment.mention.id}
          label={segment.mention.label}
        />
      ) : (
        <span key={segment.at}>{segment.text}</span>
      ),
    )}
  </>
);
