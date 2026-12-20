import type { AssistantRecordType } from '@erxes/core-contract';
import { AgentHero } from './AgentParts';
import type { ChatAgent, TeamAgent } from './chatAgent';
import { EmployeeGreeting, EmployeeStarters } from './EmployeeWelcome';
import { EmptyHero, KeyNotice, Suggestions } from './EmptyState';
import { PageGreeting, Starters } from './page/Welcome';

/** Who a blank chat is with, and where: the assistant's page greets, its side panel asks. */
interface Blank {
  agent: ChatAgent | null;
  teamAgent: TeamAgent | null;
  onPage: boolean;
  firstRun: boolean;
}

/** Above the box of a blank chat: the agent, the AI employee or the assistant's greeting. */
export const BlankHero = ({
  agent,
  teamAgent,
  onPage,
  firstRun,
  editableAvatar,
  winking,
}: Blank & { editableAvatar: boolean; winking: boolean }) => {
  if (agent) return <AgentHero agent={agent} />;

  if (teamAgent) {
    return <EmployeeGreeting agent={teamAgent} editable={editableAvatar} winking={winking} />;
  }

  return onPage ? (
    <PageGreeting winking={winking} />
  ) : (
    <EmptyHero winking={winking} firstRun={firstRun} />
  );
};

/** Under the box of a blank chat: what to ask with one click, or how to connect a provider. */
export const BlankBelow = ({
  agent,
  teamAgent,
  onPage,
  firstRun,
  noKey,
  record,
  onWink,
  onPick,
}: Blank & {
  noKey: boolean;
  record: AssistantRecordType | null;
  onWink: (winking: boolean) => void;
  onPick: (text: string) => void;
}) => {
  const starters = { noKey, onWink, onPick };

  if (agent) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center px-4 pt-2 pb-6">
        {noKey && (
          <div className="w-full max-w-3xl">
            <KeyNotice />
          </div>
        )}
      </div>
    );
  }

  if (teamAgent) return <EmployeeStarters {...starters} />;

  return onPage ? (
    <Starters {...starters} />
  ) : (
    <Suggestions {...starters} firstRun={firstRun} record={record} />
  );
};
