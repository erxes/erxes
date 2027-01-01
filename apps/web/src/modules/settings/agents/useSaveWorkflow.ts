import type { Automation, AutomationDefinition, AutomationTrigger } from '@erxes/core-contract';
import { isApiError, messageOf, orpc } from '@erxes/core-contract/client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

/** An AI workflow's definition: the trigger, then the one AI employee who does the goal. */
export const workflowDefinition = (
  trigger: AutomationTrigger,
  agentId: string,
  goal: string,
): AutomationDefinition => ({
  trigger,
  steps: [{ id: 'ai', type: 'ai', agentId, goal }],
  reentry: 'always',
});

/** What core refused in a workflow, a line each. */
export const workflowProblems = (error: Error) =>
  isApiError(error, 'INVALID_AUTOMATION') && error.data.problems.length > 0
    ? error.data.problems
    : [messageOf(error)];

/**
 * Makes or changes an AI workflow, and turns it on when `on`. One that was saved but could not be
 * turned on is changed by the next try, never made twice.
 */
export const useSaveWorkflow = (automation: Automation | null = null) => {
  const client = useQueryClient();
  const [savedId, setSavedId] = useState<string>();
  const id = savedId ?? automation?.id;

  return useMutation({
    mutationFn: async ({
      on,
      ...fields
    }: {
      name: string;
      definition: AutomationDefinition;
      on: boolean;
    }) => {
      const saved = id
        ? await orpc.automations.update.call({ id, ...fields })
        : await orpc.automations.create.call(fields);

      setSavedId(saved.id);

      return on && saved.status !== 'active'
        ? orpc.automations.activate.call({ id: saved.id })
        : saved;
    },
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: orpc.automations.key() }),
        client.invalidateQueries({ queryKey: orpc.chatMessages.key() }),
      ]),
  });
};
