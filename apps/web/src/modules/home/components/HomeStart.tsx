import { useState } from 'react';
import { AgentBloub } from '~/modules/assistant/AgentBloub';
import { AssistantAvatar } from '~/modules/assistant/AssistantAvatar';
import type { ComposerMessage } from '~/modules/assistant/Composer';
import { useGreeting } from '~/lib/useGreeting';
import { useEmployees } from '../useEmployees';
import { HomeAsk } from './HomeAsk';
import { HomeInbox } from './HomeInbox';

/** Home before a chat: a face that says hello, a box to ask, and what waits for the member. */
export const HomeStart = ({
  onAsk,
}: {
  /** Null for a member who may not chat. */
  onAsk: ((message: ComposerMessage, actsAs: string | undefined) => void) | null;
}) => {
  const { greeting } = useGreeting();
  const { employees } = useEmployees();
  const [pickedId, setPickedId] = useState<string | null>(null);
  const picked = employees.find((row) => row.id === pickedId) ?? null;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col items-center gap-6">
      <div className="flex max-w-full items-center gap-3">
        <span key={picked?.id} className="grid size-12 shrink-0 icon-pop place-items-center">
          {picked ? (
            <AgentBloub appearance={picked.look} size="lg" follow />
          ) : (
            <AssistantAvatar size={44} state="idle" follow />
          )}
        </span>
        <h1 className="home-hello truncate">{greeting}</h1>
      </div>
      {onAsk && (
        <HomeAsk
          employees={employees}
          picked={picked}
          onPick={setPickedId}
          onSend={(message) => onAsk(message, picked?.id)}
        />
      )}
      <HomeInbox />
    </div>
  );
};
