import { caller } from '@erxes/core-db';
import { z } from 'zod';
import { MEMBER_ENTRY } from '~/modules/assistant/names';
import { askTeamAgent } from '~/modules/assistant/teamAgentTask';
import { type CoreAction, parseInput } from './context';

const AskInput = z.object({
  agentId: z.string().min(1),
  prompt: z.string().trim().min(1).max(4000),
});

const unattended = (automation: string, prompt: string) =>
  `The automation "${automation}" sent this on its own: nobody is there to answer a question or fill a form. Do it with what you can look up, and deliver what it asks for.\n\n${prompt}`;

export const ASSISTANT_ACTIONS: CoreAction[] = [
  {
    type: 'core.assistant.ask',
    label: 'Ask an agent',
    description:
      'An agent on the team does a task, such as a report, within its access and the role of the member who turned the automation on; the chat is kept in their assistant',
    subject: null,
    fields: [
      { key: 'agentId', label: 'Agent', type: 'team_agent', required: true },
      {
        key: 'prompt',
        label: 'Task',
        type: 'longtext',
        required: true,
        placeholder: 'A report on Frontline conversations over the last 7 days',
      },
    ],
    outputs: [
      { key: 'answer', label: 'Answer', type: 'text' },
      { key: 'link', label: 'Link to the chat', type: 'text' },
      { key: 'threadId', label: 'Chat', type: 'text' },
    ],
    slow: true,
    call: async (ctx) => {
      const { agentId, prompt } = parseInput(ctx, AskInput);

      const { answer, threadId } = await askTeamAgent(ctx.orgId, caller('user').userId, {
        agentId,
        title: ctx.automation.name,
        content: unattended(ctx.automation.name, prompt),
        entry: {
          kind: MEMBER_ENTRY,
          data: [
            { type: 'data-automation', data: ctx.automation },
            { type: 'text', text: prompt },
          ],
        },
      });

      return { answer, link: `/assistant?thread=${threadId}`, threadId };
    },
  },
];
