import { withSystem } from '@erxes/core-db';
import { sql } from 'drizzle-orm';
import { config } from '~/config';
import { logger } from '~/logger';
import { pruneChanges } from '~/modules/assistant/changes/changes.service';
import { recoverReplies } from '~/modules/assistant/replyAlerts';
import { recoverAgents } from '~/modules/agents/recovery';
import { WORKSPACE_FILES } from '~/modules/agents/workspace/workspaceDoc';
import { pruneAudit } from '~/modules/audit/audit.service';
import { signAuditCheckpoints } from '~/modules/audit/checkpoints';
import { pruneRunDetails } from '~/modules/automations/runs.service';
import { pruneChatMessages } from '~/modules/chat/settings.service';
import { tickAutomations } from '~/modules/automations/triggers';
import { pruneEmailDeliveries } from '~/modules/email/deliveries';
import { pruneEvents } from '~/modules/events/events.service';
import { RESULT_FILES } from '~/modules/apiTools/results';
import { pruneServerFiles, pruneUploads, purgeDeletedFiles } from '~/modules/files/cleanup';
import { storage } from '~/modules/files/storage';
import { pruneCustomerNotifications } from '~/modules/customerNotifications/customerNotifications.service';
import { pruneNotifications } from '~/modules/notifications/inbox.service';
import { refreshAllEntitlements } from '~/modules/saas/entitlements';
import { defineSchedule } from '~/modules/jobs/jobs';
import { purgeExpiredTrash } from '~/modules/trash/trash.service';
import { sweepRemovedRecords } from '~/modules/dataExtensions/hostRecords';
import { purgeDeletedRecords } from '~/modules/dataExtensions/recycleBin';
import { pruneDeliveries } from '~/modules/webhooks/webhookDelivery';

const log = logger.child({ component: 'maintenance' });

const HOUR = 60 * 60 * 1000;

/**
 * Unfinished uploads, the assistant's old result files, old audit entries, read notifications, webhook
 * deliveries and old events, the recycle bin and SaaS entitlements. Each
 * step spans organisations (a system scope of its own) and is idempotent.
 */
const cleanup = async () => {
  const uploads = await withSystem('cleanup: uploads', (tx) =>
    pruneUploads(tx, config.files.pendingTtlHours),
  );

  const results = await withSystem('cleanup: assistant result files', (tx) =>
    pruneServerFiles(tx, RESULT_FILES.source, RESULT_FILES.days),
  );

  const workspace = await withSystem('cleanup: assistant workspace files', (tx) =>
    pruneServerFiles(tx, WORKSPACE_FILES.source, WORKSPACE_FILES.days),
  );

  await purgeDeletedFiles();

  await storage().sweepUploads?.(config.files.pendingTtlHours * HOUR);

  const audit = await withSystem('cleanup: audit', (tx) =>
    pruneAudit(tx, config.retention.auditDays),
  );

  const read =
    (await withSystem('cleanup: notifications', (tx) =>
      pruneNotifications(tx, config.retention.readNotificationDays),
    )) +
    (await withSystem('cleanup: customer notifications', (tx) =>
      pruneCustomerNotifications(tx, config.retention.readNotificationDays),
    ));

  await withSystem('cleanup: webhook deliveries', (tx) =>
    pruneDeliveries(tx, config.retention.eventDays),
  );
  await withSystem('cleanup: email deliveries', (tx) => pruneEmailDeliveries(tx));

  const runs = await withSystem('cleanup: automation run details', (tx) =>
    pruneRunDetails(tx, config.retention.runDetailDays),
  );

  const chat = await withSystem('cleanup: chat messages', (tx) => pruneChatMessages(tx));

  await withSystem('cleanup: assistant changes', (tx) => pruneChanges(tx));

  await withSystem('cleanup: recycle bin', (tx) => purgeExpiredTrash(tx));
  await purgeDeletedRecords();
  await sweepRemovedRecords();
  // Read-only plugins past their grace period turn off here.
  await refreshAllEntitlements();
  await withSystem('cleanup: deletion counters', (tx) =>
    tx.execute(sql`delete from core_deletion_counters where bucket < now() - interval '1 day'`),
  );

  const handled = await withSystem('cleanup: events', (tx) =>
    pruneEvents(tx, config.retention.eventDays),
  );

  if (uploads || results || workspace || audit || read || handled || runs || chat) {
    log.info(
      {
        uploads,
        results,
        workspace,
        audit,
        notifications: read,
        events: handled,
        runDetails: runs,
        chatMessages: chat,
      },
      'cleanup removed old records',
    );
  }
};

/** Core's schedules: one job per occurrence for the whole deployment (pg-boss's cron). */
export const MAINTENANCE = [
  defineSchedule({
    queue: 'maintenance.cleanup',
    cron: '0 * * * *',
    timeoutSeconds: 900,
    run: cleanup,
  }),
  // Deleted files lose their bytes within a minute (retried while storage fails).
  defineSchedule({ queue: 'files.purge', cron: '* * * * *', run: purgeDeletedFiles }),
  // Scheduled and date automations.
  defineSchedule({ queue: 'automations.tick', cron: '* * * * *', run: tickAutomations }),
  // Agent runs a restart or a crash cut off go on here, once their lease runs out.
  defineSchedule({ queue: 'agents.recover', cron: '* * * * *', run: recoverAgents }),
  defineSchedule({ queue: 'assistant.recover', cron: '* * * * *', run: recoverReplies }),
  // Signed audit checkpoints: tampering is caught back to the last one.
  defineSchedule({
    queue: 'audit.checkpoints',
    cron: '*/10 * * * *',
    run: () => withSystem('audit checkpoints', (tx) => signAuditCheckpoints(tx)),
  }),
];
