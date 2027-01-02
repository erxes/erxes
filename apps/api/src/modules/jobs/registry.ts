import { MAINTENANCE } from '~/lib/maintenance';
import { mentionReplyJob } from '~/modules/assistant/mentionReply';
import { replyJob } from '~/modules/assistant/replyAlerts';
import { assistantPushJob } from '~/modules/notifications/assistantPush';
import { chatAgentJob } from '~/modules/chat/agentReply';
import { chatBridgeJob } from '~/modules/chat/bridges/delivery';
import { chatChangeJob } from '~/modules/chat/bridges/changes';
import { chatInboundJob } from '~/modules/chat/bridges/inbound';
import { chatCallJob, closeMeetingJob } from '~/modules/chat/calls/callJobs';
import { escalationExpiryJob } from '~/modules/assistant/works/escalationJob';
import { workTurnJob } from '~/modules/assistant/works/workJob';
import { auditStreamJob, auditStreamsSchedule } from '~/modules/audit/streamDelivery';
import { pollSchedule } from '~/modules/integrations/polls';
import { subscriptionSync } from '~/modules/integrations/subscriptionSync';
import { workspaceDeletionJob } from '~/modules/saas/deletion';
import { resealSchedule } from '~/modules/secrets/vault';
import { licenseSchedule } from '~/modules/license/activation';
import { loyaltyDaily } from '~/modules/loyalty/daily';
import { tierRecheckJob } from '~/modules/loyalty/tiers';
import { advanceJob, callJob, slowCallJob } from '~/modules/automations/engine';
import { broadcastRepeat } from '~/modules/broadcasts/repeating';
import { BROADCAST_JOBS } from '~/modules/broadcasts/starting';
import { fireJob } from '~/modules/automations/triggers';
import { ebarimtSyncJob } from '~/modules/ebarimt/sync';
import { emailJob } from '~/modules/email/email';
import { domainsSchedule } from '~/modules/email/domains';
import { rampSchedule } from '~/modules/email/rampEvaluation';
import { rampNoticeJob } from '~/modules/email/rampNotices';
import { cloudflareMoveJob } from '~/modules/files/cloudflareMove';
import { CONSUMER_JOBS } from '~/modules/events/consumers';
import { mcpSignInJob, mcpSignInsSchedule } from '~/modules/mcpClient/keepSignedIn';
import { msdOrderJob } from '~/modules/msdynamics/sync';
import { paymentCheckJob } from '~/modules/payments/invoiceChecks';
import { refundCheckJob, refundCheckRestart } from '~/modules/payments/refundChecks';
import { pluginEventJob } from '~/modules/plugins/pluginEvents';
import { pluginJob, pluginJobSchedules } from '~/modules/plugins/pluginJobs';
import { smsJob } from '~/modules/sms/sms';
import { exportRunJob } from '~/modules/transfer/exports.service';
import { importCheckJob, importRunJob, importUndoJob } from '~/modules/transfer/importJobs';
import { importParseJob } from '~/modules/transfer/importParse';
import { pluginImportCheckJob, pluginImportRunJob } from '~/modules/transfer/pluginImport';
import { deliverJob } from '~/modules/webhooks/webhookDelivery';

/** Every queue core runs: its jobs, the event consumers and the schedules. */
export const JOBS = [
  deliverJob,
  advanceJob,
  callJob,
  slowCallJob,
  mentionReplyJob,
  replyJob,
  assistantPushJob,
  chatAgentJob,
  chatBridgeJob,
  chatInboundJob,
  chatChangeJob,
  chatCallJob,
  closeMeetingJob,
  workTurnJob,
  escalationExpiryJob,
  fireJob,
  emailJob,
  rampSchedule,
  domainsSchedule,
  rampNoticeJob,
  smsJob,
  paymentCheckJob,
  refundCheckJob,
  refundCheckRestart,
  ebarimtSyncJob,
  msdOrderJob,
  pluginEventJob,
  pluginJob,
  pluginJobSchedules,
  auditStreamJob,
  importParseJob,
  importCheckJob,
  importRunJob,
  importUndoJob,
  pluginImportCheckJob,
  pluginImportRunJob,
  exportRunJob,
  cloudflareMoveJob,
  ...BROADCAST_JOBS,
  broadcastRepeat,
  ...CONSUMER_JOBS,
  ...MAINTENANCE,
  auditStreamsSchedule,
  resealSchedule,
  licenseSchedule,
  loyaltyDaily,
  tierRecheckJob,
  subscriptionSync,
  mcpSignInJob,
  mcpSignInsSchedule,
  workspaceDeletionJob,
  pollSchedule,
].flatMap((definition) => definition.queues);
