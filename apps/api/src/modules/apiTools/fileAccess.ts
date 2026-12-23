import type { ModelRef } from '@earendil-works/pi-durable';
import { type Caller, enterScope, withOrg } from '@erxes/core-db';
import { ORPCError } from '@orpc/server';
import { decideKeyCall } from '~/http/access';
import { type UsedByNow, usedByNow } from '~/modules/agents/agent';
import {
  type AgentFilesOfThread,
  uploadedFilesOf,
} from '~/modules/agents/workspace/agentFileIndex';
import { heldFileText } from '~/modules/assistant/fileText';
import { readFileBytes, readyFilesOfCaller } from '~/modules/files/files.service';
import { refusal } from './results';

export type FileAccessMember = Extract<Caller, { type: 'user' }>;

export interface FileAccessScope {
  caller: () => Promise<FileAccessMember | null>;
  orgId: string;
  usedBy?: UsedByNow;
  stopped?: AbortSignal | undefined;
  runsOn?: (() => Promise<ModelRef | undefined>) | undefined;
  /** The agent whose files the chat reads with its own workspace's, and lists its own among. */
  agentFiles?: AgentFilesOfThread | undefined;
}

const UNAVAILABLE = refusal('FILE_UNAVAILABLE', 'No file of yours has this id');

export const opensFiles = (member: FileAccessMember) =>
  !member.key || decideKeyCall({ ...member, key: member.key }, 'files.get').allowed;

/** The file when the member stored it, or when someone uploaded it to the agent's files. */
export const readableFile = (scope: FileAccessScope, member: FileAccessMember, id: string) =>
  enterScope(member, scope.orgId, () =>
    withOrg(scope.orgId, async (tx) => {
      const [own] = await readyFilesOfCaller(tx, [id]);

      if (own || !scope.agentFiles) return own;

      const [uploaded] = await uploadedFilesOf(tx, scope.agentFiles, [id]);

      return uploaded?.file;
    }),
  );

export const readOwnFile = async (scope: FileAccessScope, id: string) => {
  const member = await scope.caller();

  if (!member) return UNAVAILABLE;

  if (!opensFiles(member)) return refusal('DENIED', "This key's access doesn't open files");

  const file = await readableFile(scope, member, id);

  if (!file) return UNAVAILABLE;

  const usedBy = scope.usedBy && (await usedByNow(scope.usedBy));

  return enterScope(member, scope.orgId, () =>
    heldFileText(scope.orgId, file, { ...scope, usedBy }),
  );
};

export const readOwnFileBytes = async (scope: FileAccessScope, id: string, maxBytes?: number) => {
  const member = await scope.caller();

  if (!member) return UNAVAILABLE;

  if (!opensFiles(member)) return refusal('DENIED', "This key's access doesn't open files");

  const file = await readableFile(scope, member, id);

  if (!file) return UNAVAILABLE;

  if (maxBytes !== undefined && file.size > maxBytes) {
    return refusal(
      'FILE_TOO_LARGE',
      `Files up to ${Math.round(maxBytes / (1024 * 1024))} MB can be read`,
    );
  }

  try {
    const read = await readFileBytes(scope.orgId, file.id);

    return { ok: true as const, file: read.row, body: read.body };
  } catch (error) {
    if (error instanceof ORPCError && error.code === 'NOT_FOUND') {
      return refusal('FILE_UNAVAILABLE', 'The file was deleted');
    }

    throw error;
  }
};
