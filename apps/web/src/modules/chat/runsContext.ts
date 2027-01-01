import { createContext } from 'react';
import type { TeamAgent } from '~/modules/assistant/chatAgent';
import type { EmployeeRun } from '~/modules/assistant/employeeRuns';

/** What the AI employee of a direct chat did, by the message that shows it; null in any other chat. */
export const ChatRunsContext = createContext<{
  agent: TeamAgent;
  runs: Map<string, EmployeeRun>;
} | null>(null);
