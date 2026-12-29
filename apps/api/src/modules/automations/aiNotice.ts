import { REFERENCE_PATTERN } from '@erxes/core-contract';
import { runAs, system, withOrg } from '@erxes/core-db';
import { logger } from '~/logger';
import { stripUiBlocks } from '~/modules/assistant/ui';
import { notify } from '~/modules/notifications/notifications.service';

const log = logger.child({ component: 'automations' });

const EXCERPT_MAX = 180;

/** The start of an answer as plain text: no interface block, reference or Markdown mark. */
const excerptOf = (answer: string) => {
  const plain = stripUiBlocks(answer, ' ')
    .replaceAll(REFERENCE_PATTERN, '')
    // Code fences and the line under a table's head.
    .replaceAll(/^\s*(?:```.*|\|?[\s:|-]*-{3}[\s:|-]*)$/gm, ' ')
    .replaceAll(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replaceAll(/^\s*(?:#{1,6}|>|[-*+])\s+/gm, '')
    .replaceAll(/[*`~]|(?<!\w)_+|_+(?!\w)/g, '')
    .replaceAll(/[\s|]+/g, ' ')
    .trim();

  return plain.length > EXCERPT_MAX ? `${plain.slice(0, EXCERPT_MAX - 1).trimEnd()}…` : plain;
};

/**
 * Tells the member an AI workflow acts for that it finished, from its AI employee, with a link to
 * the chat that has the answer. The work is done by then: a failure here is logged, not thrown.
 */
export const tellFinished = async (
  orgId: string,
  memberId: string,
  run: {
    workflow: { id: string; name: string };
    agentId: string;
    threadId: string;
    link: string;
    answer: string;
    channelId?: string | undefined;
    messageId?: string | undefined;
  },
) => {
  const { workflow, agentId, threadId, link, answer, channelId, messageId } = run;

  try {
    await runAs(system('AI workflow finished'), () =>
      withOrg(orgId, (tx) =>
        notify(tx, {
          userIds: [memberId],
          actorUserId: agentId,
          kind: 'core.automation.finished',
          title: workflow.name,
          body: excerptOf(answer) || undefined,
          link,
          entityType: 'automation',
          entityId: workflow.id,
          dedupeKey: `automation-finished:${threadId}`,
          data: {
            threadId,
            ...(channelId ? { channelId } : {}),
            ...(messageId ? { messageId } : {}),
          },
        }),
      ),
    );
  } catch (error) {
    log.warn(
      { err: error, workflow: workflow.id, threadId },
      'could not notify about a finished run',
    );
  }
};
