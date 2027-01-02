import type { Reply } from '../apps/api/src/__tests__/fakeModel';
import type { Turn } from './assistantTurn';

const QUESTION = 'Call them this week?';

/** Work on a record: it asks its member once, then says how it went. */
export const workReply = ({ asked }: Turn): Reply | null => {
  if (asked.includes('What is asked of you: Plan a call'))
    return { tool: 'askTeam', input: { text: QUESTION, options: ['Yes, this week', 'Later'] } };

  const answer = asked.split(`answered "${QUESTION}": `)[1];

  return answer
    ? {
        tool: 'finishWork',
        input: { outcome: 'done', summary: `The call is planned: ${answer}.` },
      }
    : null;
};
