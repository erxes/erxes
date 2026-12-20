import { enterScope, system } from '@erxes/core-db';
import { z } from 'zod';
import { config } from '~/config';
import { logger } from '~/logger';
import { inOrder } from '~/lib/sequence';
import { OutboundError, requestOutbound } from '~/lib/outbound';
import { storeServerFile } from '~/modules/files/files.service';

const log = logger.child({ component: 'chat-bridge-files' });

/** A file another app's message carries: where the app serves it, for a while. */
export const RemoteFile = z.object({
  url: z.string(),
  name: z.string(),
  contentType: z.string(),
  size: z.number(),
});

export type RemoteFile = z.infer<typeof RemoteFile>;

/** The most files one message brings in. */
const MAX_FILES = 10;

const MB = 1024 * 1024;

/**
 * Copies a bridged message's files into the organisation's storage, as the bridge, since the
 * app's links expire (Discord's within a day). Outside any scope: each is fetched, then stored.
 * A file over the deployment's size limit, or one the app no longer serves, stays behind:
 * its name goes in `missed`.
 */
export const copyFiles = async (orgId: string, remote: RemoteFile[]) => {
  const maxBytes = config.files.maxSizeMb * MB;
  const fileIds: string[] = [];
  const missed: string[] = [];

  await inOrder(remote.slice(0, MAX_FILES), async (file) => {
    if (file.size > maxBytes) {
      missed.push(file.name);

      return;
    }

    try {
      const answer = await requestOutbound(file.url, {
        method: 'GET',
        body: '',
        headers: {},
        timeoutMs: 60_000,
        maxBytes,
        overflow: 'fail',
      });

      if (answer.status !== 200) throw new OutboundError(`the app answered ${answer.status}`);

      const stored = await enterScope(system('chat bridge'), orgId, () =>
        storeServerFile(orgId, {
          name: file.name,
          contentType: file.contentType,
          body: answer.body,
          source: 'chat',
        }),
      );

      fileIds.push(stored.id);
    } catch (error) {
      if (!(error instanceof OutboundError)) throw error;

      log.warn({ err: error, orgId, file: file.name }, 'chat bridge: a file did not come in');
      missed.push(file.name);
    }
  });

  return { fileIds, missed };
};
