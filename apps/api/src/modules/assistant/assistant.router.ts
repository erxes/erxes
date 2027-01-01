import { db } from '@erxes/core-db';
import { audited, recordOf, scoped, unscoped } from '~/orpc';
import {
  deleteAgentFile,
  listAgentFiles,
  readAgentFile,
  saveAgentFile,
} from './agentFiles.service';
import { getAppearance, setMemoryOn, updateAppearance } from './appearance.service';
import {
  clearMyMemories,
  myMemories,
  mySkills,
  removeMyMemory,
  removeMySkill,
  saveMyMemory,
  saveMySkill,
} from './assistantMemory.service';
import { listAllowances, removeAllowance } from './changes/allowances.service';
import { decideChange, listChanges, undoChanges } from './changes/changes.service';
import {
  deleteThread,
  sendMessage,
  stopThread,
  threadEntries,
  watchThread,
  withdrawMessage,
} from './chat.service';
import { listModels, listProviders } from './models.service';
import {
  listPublishedArtifacts,
  publishArtifact,
  unpublishArtifact,
} from './publishedArtifacts.service';
import { readRecord, UNAVAILABLE } from './records';
import { seenReply } from './replyAlerts';
import { findReference } from './references.service';
import { getSettings, updateSettings } from './settings.service';
import { listSubagents } from './subagents.service';
import { listThreads, readThread, updateThread } from './threads.service';

export const assistantRouter = {
  providers: scoped.assistant.providers.handler(() => listProviders(db())),
  models: unscoped.assistant.models.handler(() => listModels()),
  threads: scoped.assistant.threads.handler(({ input }) => listThreads(db(), input)),
  thread: scoped.assistant.thread.handler(({ input }) => readThread(db(), input.id)),
  send: unscoped.assistant.send.handler(({ input }) => sendMessage(input)),
  withdraw: unscoped.assistant.withdraw.handler(({ input }) =>
    withdrawMessage(input.id, input.messageId),
  ),
  watch: unscoped.assistant.watch.handler(({ input, signal, context }) => {
    // An event stream: the web image's nginx would buffer it under /core/ (apps/web/deploy).
    context.res?.setHeader('X-Accel-Buffering', 'no');

    return watchThread(input, signal ?? AbortSignal.any([]));
  }),
  entries: unscoped.assistant.entries.handler(({ input }) => threadEntries(input)),
  subagents: scoped.assistant.subagents.handler(({ input }) => listSubagents(db(), input)),
  changes: scoped.assistant.changes.handler(({ input }) => listChanges(db(), input.id)),
  // The change runs outside a transaction: its procedure opens its own.
  decideChange: unscoped.assistant.decideChange.handler(({ input }) =>
    decideChange(input.id, input.decision),
  ),
  undoChanges: unscoped.assistant.undoChanges.handler(({ input }) =>
    undoChanges(input.id, input.changeIds),
  ),
  allowances: scoped.assistant.allowances.handler(({ input }) =>
    listAllowances(db(), input.agentId ?? null),
  ),
  removeAllowance: scoped.assistant.removeAllowance.handler(({ input }) =>
    removeAllowance(db(), input.id),
  ),
  files: scoped.assistant.files.handler(({ input }) => listAgentFiles(db(), input)),
  // The file's bytes are read outside a transaction: the service opens its own short scopes.
  fileContent: unscoped.assistant.fileContent.handler(({ input }) => readAgentFile(input.id)),
  saveFile: scoped.assistant.saveFile.handler(({ input }) =>
    audited(
      (tx) => saveAgentFile(tx, input),
      (row) => recordOf('assistant_file', 'saved', row.id, { name: row.path }),
    ),
  ),
  deleteFile: scoped.assistant.deleteFile.handler(async ({ input }) => {
    await audited(
      (tx) => deleteAgentFile(tx, input.id),
      (row) => recordOf('assistant_file', 'deleted', row.id, { name: row.path }),
    );

    return { ok: true as const };
  }),
  updateThread: scoped.assistant.updateThread.handler(({ input: { id, ...changes } }) =>
    updateThread(db(), id, changes),
  ),
  stopThread: scoped.assistant.stopThread.handler(({ input }) => stopThread(db(), input.id)),
  seenReply: scoped.assistant.seenReply.handler(({ input }) =>
    seenReply(db(), input.id, input.answer),
  ),
  removeThread: scoped.assistant.removeThread.handler(({ input }) => deleteThread(db(), input.id)),
  reference: scoped.assistant.reference.handler(async ({ input }) => {
    const found = await findReference(db(), input.handle);

    return found ? readRecord(found.type, found.id) : UNAVAILABLE;
  }),
  record: scoped.assistant.record.handler(({ input }) => readRecord(input.type, input.id)),
  appearance: scoped.assistant.appearance.handler(() => getAppearance(db())),
  updateAppearance: scoped.assistant.updateAppearance.handler(({ input }) =>
    updateAppearance(db(), input),
  ),
  memories: scoped.assistant.memories.handler(() => myMemories(db())),
  setMemory: scoped.assistant.setMemory.handler(({ input }) => setMemoryOn(db(), input.enabled)),
  saveMemory: scoped.assistant.saveMemory.handler(({ input }) => saveMyMemory(db(), input)),
  removeMemory: scoped.assistant.removeMemory.handler(({ input }) =>
    removeMyMemory(db(), input.id),
  ),
  clearMemories: scoped.assistant.clearMemories.handler(() => clearMyMemories(db())),
  skills: scoped.assistant.skills.handler(() => mySkills(db())),
  saveSkill: scoped.assistant.saveSkill.handler(({ input }) =>
    audited(
      (tx) => saveMySkill(tx, input),
      (row) =>
        recordOf('assistant_skill', input.scope === 'org' ? 'org_saved' : 'saved', row.id, row),
    ),
  ),
  removeSkill: scoped.assistant.removeSkill.handler(({ input }) =>
    audited(
      (tx) => removeMySkill(tx, input.id),
      () => recordOf('assistant_skill', 'removed', input.id),
    ),
  ),
  // The page's bytes are written outside a transaction: the service opens its own short scopes.
  publishArtifact: unscoped.assistant.publishArtifact.handler(({ input }) =>
    publishArtifact(input),
  ),
  listPublishedArtifacts: scoped.assistant.listPublishedArtifacts.handler(({ input }) =>
    listPublishedArtifacts(db(), input),
  ),
  unpublishArtifact: scoped.assistant.unpublishArtifact.handler(({ input }) =>
    unpublishArtifact(db(), input.id),
  ),
  settings: scoped.assistant.settings.handler(() => getSettings(db())),
  updateSettings: scoped.assistant.updateSettings.handler(({ input }) =>
    audited(
      (tx) => updateSettings(tx, input),
      () => [
        ...(input.codeMode === undefined
          ? []
          : [
              {
                action: 'settings.assistant_code_mode_changed',
                targetType: 'organization',
                metadata: { codeMode: input.codeMode },
              },
            ]),
        ...(input.defaultProvider === undefined
          ? []
          : [
              {
                action: 'settings.assistant_default_model_changed',
                targetType: 'organization',
                metadata: { provider: input.defaultProvider, model: input.defaultModel },
              },
            ]),
      ],
    ),
  ),
};
