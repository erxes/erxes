import {
  type AssistantAttachment,
  AssistantFileType,
  AssistantImageType,
  assistantFileLimitMb,
} from '@erxes/core-contract';
import type { ModelRef } from '@earendil-works/pi-durable';
import { caller, withOrg } from '@erxes/core-db';
import { fail } from '~/http/errors';
import { workerGate } from '~/lib/workers';
import type { UsedBy } from '~/modules/agents/agent';
import { describeError, refusal } from '~/modules/apiTools/results';
import { readFileBytes, readyFile, readyFilesOfCaller } from '~/modules/files/files.service';
import { MB, READ_TIMEOUT_MS, readOne } from './attachments';
import { DocumentTextError } from './documentText';
import { ocrScannedPdf } from './ocrPdf';

const TEXT_MAX = 2_000_000;

const SCANNED_MESSAGE = 'The PDF has no text in it: its pages are probably scanned';

const fileReads = workerGate(2, 8);

const unreadable = (error: unknown) =>
  error instanceof DocumentTextError
    ? fail(error.busy ? 'FILE_BUSY' : 'FILE_UNREADABLE', error.message)
    : error;

const callerUsedBy = (): UsedBy => {
  const who = caller();

  if (who.type === 'plugin') {
    return { source: 'plugin_agent', plugin: who.plugin, agentKey: 'files-ocr', userId: null };
  }

  if (who.type === 'user') return { source: 'assistant', userId: who.userId };

  return { source: 'plugin_agent', plugin: 'core', agentKey: 'files-ocr', userId: null };
};

const readContent = async (orgId: string, file: AssistantAttachment) => {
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
    return await readOne(file, bytes, TEXT_MAX, false);
  } catch (error) {
    throw unreadable(error);
  } finally {
    void settled.then(fileReads.release);
  }
};

/** Who reads a file's text: `stopped` aborts with the asking run, `runsOn` gives that run's model. */
interface TextReader {
  usedBy?: UsedBy | undefined;
  stopped?: AbortSignal | undefined;
  runsOn?: (() => Promise<ModelRef | undefined>) | undefined;
}

const readText = async (
  orgId: string,
  file: AssistantAttachment,
  { usedBy = callerUsedBy(), stopped, runsOn }: TextReader = {},
) => {
  const content = await readContent(orgId, file);

  if (content.kind === 'scanned-pdf') {
    const ocr = await ocrScannedPdf(orgId, content.images, {
      usedBy,
      stopped,
      runsOn: await runsOn?.(),
      usageKey: `ocr:${file.id}`,
      maxChars: TEXT_MAX,
    });

    if (ocr) {
      return {
        name: file.name,
        text: ocr.text,
        truncated: ocr.truncated || content.omittedImages > 0 || content.omittedPages > 0,
      };
    }

    throw fail('FILE_UNREADABLE', SCANNED_MESSAGE);
  }

  if (content.kind === 'image' || content.scanned) {
    throw fail('FILE_UNREADABLE', SCANNED_MESSAGE);
  }

  return { name: file.name, text: content.text, truncated: content.cut !== null };
};

export const fileText = async (orgId: string, id: string) =>
  readText(orgId, await withOrg(orgId, (tx) => readyFile(tx, id)));

export const ownFileText = async (orgId: string, id: string, reader: TextReader = {}) => {
  const [file] = await withOrg(orgId, (tx) => readyFilesOfCaller(tx, [id]));

  return file
    ? readText(orgId, file, reader).catch(describeError)
    : refusal('FILE_UNAVAILABLE', 'No file of yours has this id');
};
