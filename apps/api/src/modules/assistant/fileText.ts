import {
  type AssistantAttachment,
  AssistantFileType,
  AssistantImageType,
  assistantFileLimitMb,
} from '@erxes/core-contract';
import { withOrg } from '@erxes/core-db';
import { fail } from '~/http/errors';
import { workerGate } from '~/lib/workers';
import { describeError, refusal } from '~/modules/apiTools/results';
import { readFileBytes, readyFile, readyFilesOfCaller } from '~/modules/files/files.service';
import { MB, READ_TIMEOUT_MS, readOne } from './attachments';
import { DocumentTextError } from './documentText';

const TEXT_MAX = 2_000_000;

const fileReads = workerGate(2, 8);

const unreadable = (error: unknown) =>
  error instanceof DocumentTextError
    ? fail(error.busy ? 'FILE_BUSY' : 'FILE_UNREADABLE', error.message)
    : error;

const readText = async (orgId: string, file: AssistantAttachment) => {
  if (
    !AssistantFileType.safeParse(file.contentType).success ||
    AssistantImageType.safeParse(file.contentType).success
  ) {
    throw fail(
      'FILE_NOT_TEXT',
      'Only PDF, Word, Excel, CSV, JSON, Markdown and text files can be read',
    );
  }

  const maxSizeMb = assistantFileLimitMb(file.contentType);

  if (file.size > maxSizeMb * MB) {
    throw fail('FILE_TOO_LARGE', `Files up to ${maxSizeMb} MB can be read`, { maxSizeMb });
  }

  if ((await fileReads.acquire(AbortSignal.timeout(READ_TIMEOUT_MS))) !== 'granted') {
    throw fail('FILE_BUSY', 'Other files are being read; try again in a moment');
  }

  const bytes = readFileBytes(orgId, file.id);

  const settled = bytes.then(
    () => undefined,
    () => undefined,
  );

  try {
    const content = await readOne(file, bytes, TEXT_MAX, false);

    if (content.kind === 'image' || content.scanned) {
      throw new DocumentTextError('The PDF has no text in it: its pages are probably scanned');
    }

    return { name: file.name, text: content.text, truncated: content.cut !== null };
  } catch (error) {
    throw unreadable(error);
  } finally {
    void settled.then(fileReads.release);
  }
};

export const fileText = async (orgId: string, id: string) =>
  readText(orgId, await withOrg(orgId, (tx) => readyFile(tx, id)));

export const ownFileText = async (orgId: string, id: string) => {
  const [file] = await withOrg(orgId, (tx) => readyFilesOfCaller(tx, [id]));

  return file
    ? readText(orgId, file).catch(describeError)
    : refusal('FILE_UNAVAILABLE', 'No file of yours has this id');
};
