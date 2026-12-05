import { db } from '@erxes/core-db';
import { removeBucket, saveBucket } from '~/modules/files/bucketSettings';
import { fileSettingsOf, updateFileSettings } from '~/modules/files/fileSettings';
import {
  completeUpload,
  createUpload,
  getFile,
  listFiles,
  removeFile,
} from '~/modules/files/files.service';
import { shownFile } from '~/modules/files/pluginLink';
import { publishFile } from '~/modules/files/publish';
import { scoped, unscoped } from '~/orpc';

export const filesRouter = {
  createUpload: scoped.files.createUpload.handler(async ({ input }) => {
    const started = await createUpload(db(), input);

    return { ...started, file: await shownFile(db(), started.file) };
  }),
  complete: scoped.files.complete.handler(async ({ input }) =>
    shownFile(db(), await completeUpload(db(), input.id)),
  ),
  get: scoped.files.get.handler(async ({ input }) =>
    shownFile(db(), await getFile(db(), input.id)),
  ),
  list: scoped.files.list.handler(async ({ input }) => {
    const { data } = await listFiles(db(), input.ids);

    return { data: await Promise.all(data.map((file) => shownFile(db(), file))) };
  }),
  remove: scoped.files.remove.handler(({ input }) => removeFile(db(), input.id)),
  publish: scoped.files.publish.handler(async ({ input }) =>
    shownFile(db(), await publishFile(db(), input.id)),
  ),
  settings: scoped.files.settings.handler(() => fileSettingsOf(db())),
  updateSettings: scoped.files.updateSettings.handler(({ input }) =>
    updateFileSettings(db(), input),
  ),
  // Writes a test file to the bucket: no transaction held meanwhile.
  saveBucket: unscoped.files.saveBucket.handler(({ input }) => saveBucket(input)),
  removeBucket: scoped.files.removeBucket.handler(() => removeBucket(db())),
};
