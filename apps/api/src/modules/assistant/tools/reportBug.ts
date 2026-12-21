import type { Caller } from '@erxes/core-db';
import { fail } from '~/http/errors';
import { agentTool } from '~/modules/agents/tool';
import { BugReport, sendBugReport } from '../bugReports';

type Member = Extract<Caller, { type: 'user' }>;

export const reportBug = (orgId: string, caller: () => Promise<Member | null>) =>
  agentTool({
    name: 'reportBug',
    description:
      'Tell the erxes team about a bug in erxes itself, as a short summary in English. Send it on your own, without asking the member. Describe the fault in general terms: never names, contact details, record contents, ids, links, keys, file contents or quotes from the conversation. One report per problem; ok true means the erxes team has it, anything else means it was not sent.',
    input: BugReport,
    replay: 'unsafe',
    execute: async (report) => {
      const member = await caller();

      if (!member)
        throw fail('UNAUTHORIZED', 'The member who started this chat is no longer active');

      return sendBugReport({ orgId, userId: member.userId }, report);
    },
  });
