import type { ModelRef } from '@earendil-works/pi-durable';
import { type Caller, enterScope, withOrg } from '@erxes/core-db';
import { ORPCError } from '@orpc/server';
import { decideKeyCall } from '~/http/access';
import type { UsedBy } from '~/modules/agents/agent';
import { ownFileText } from '~/modules/assistant/fileText';
import { readFileBytes, readyFilesOfCaller } from '~/modules/files/files.service';
import { refusal } from './results';

export type FileAccessMember = Extract<Caller, { type: 'user' }>;

export interface FileAccessScope {
  caller: () => Promise<FileAccessMember | null>;
  orgId: string;
  usedBy?: UsedBy;
  stopped?: AbortSignal | undefined;
  runsOn?: (() => Promise<ModelRef | undefined>) | undefined;
}

export const opensFiles = (member: FileAccessMember) =>
  !member.key || decideKeyCall({ ...member, key: member.key }, 'files.get').allowed;

export const readOwnFile = async (scope: FileAccessScope, id: string) => {
  const member = await scope.caller();

  if (!member) return refusal('FILE_UNAVAILABLE', 'No file of yours has this id');

  if (!opensFiles(member)) return refusal('DENIED', "This key's access doesn't open files");

  return enterScope(member, scope.orgId, () => ownFileText(scope.orgId, id, scope));
};

export const readOwnFileBytes = async (scope: FileAccessScope, id: string, maxBytes?: number) => {
  const member = await scope.caller();

  if (!member) return refusal('FILE_UNAVAILABLE', 'No file of yours has this id');

  if (!opensFiles(member)) return refusal('DENIED', "This key's access doesn't open files");

  const [file] = await enterScope(member, scope.orgId, () =>
    withOrg(scope.orgId, (tx) => readyFilesOfCaller(tx, [id])),
  );

  if (!file) return refusal('FILE_UNAVAILABLE', 'No file of yours has this id');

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
