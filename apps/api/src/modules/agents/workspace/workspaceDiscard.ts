import type { Context } from '@earendil-works/chord/context';
import type { ToolExecutionApi } from '@earendil-works/pi-durable';
import { withOrg } from '@erxes/core-db';
import { logger } from '~/logger';
import { discardFile } from '~/modules/files/files.service';
import { WorkspaceDoc } from './workspaceDoc';

const log = logger.child({ component: 'workspace' });

/** Discards a file the manifest no longer names; a failure is logged and left to the retention prune. */
export const discardQuietly = (orgId: string, fileId: string, reason: string) =>
  withOrg(orgId, (tx) => discardFile(tx, fileId)).catch((error: unknown) => {
    log.warn({ err: error, fileId }, reason);
  });

/**
 * After a manifest commit failed: discards the stored file unless the manifest names it after
 * all. When the manifest can't be read either, the file stays for the retention prune.
 */
export const discardUnlessSaved = async (
  orgId: string,
  api: ToolExecutionApi,
  context: Context,
  fileId: string,
) => {
  try {
    const doc = await api.snapshot(WorkspaceDoc, context);
    const saved = Object.values(doc?.files ?? {}).some((entry) => entry.fileId === fileId);

    if (!saved) await discardQuietly(orgId, fileId, 'workspace: could not discard unsaved file');
  } catch (error) {
    log.warn({ err: error, fileId }, 'workspace: could not check an unsaved file');
  }
};
