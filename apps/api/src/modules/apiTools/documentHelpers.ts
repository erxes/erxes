import { z } from 'zod';
import { runWorker } from '~/lib/runWorker';
import { workerGate } from '~/lib/workers';
import { WORKSPACE_LIMITS } from '~/modules/agents/workspace/workspaceDoc';
import type { WorkspaceHandle } from '~/modules/agents/workspace/workspace.service';
import { DocumentAnswer, type DocumentJob, JobRefusal, jsonInput } from './documentJob';
import { type FileAccessScope, readOwnFileBytes } from './fileAccess';
import { refusal } from './results';

const CSV_MIME = 'text/csv';

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const JOB_TIMEOUT_MS = 30_000;

const JOB_HEAP_MB = 384;

const BASE64_PATTERN = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

const WriteOptions = z.object({
  contentType: z.string().trim().max(128).optional(),
  summary: z.string().trim().max(200).optional(),
});

const StoredSource = z.union([
  z.object({ path: z.string().trim().min(1).max(200) }),
  z.object({ fileId: z.string().trim().min(1).max(64) }),
]);

const CsvSource = z.union([StoredSource, z.object({ text: z.string().max(2_000_000) })]);

export const WORKSPACE_PRELUDE = `
globalThis.workspace = {
  list: async (prefix) => JSON.parse(await __host_workspace_list(String(prefix ?? ''))),
  readText: async (path) => JSON.parse(await __host_workspace_readText(String(path))),
  readJson: async (path) => JSON.parse(await __host_workspace_readJson(String(path))),
  readBase64: async (path) => JSON.parse(await __host_workspace_readBase64(String(path))),
  writeText: async (path, content, options) => JSON.parse(await __host_workspace_writeText(String(path), String(content), JSON.stringify(options ?? {}))),
  writeJson: async (path, value, options) => JSON.parse(await __host_workspace_writeJson(String(path), JSON.stringify(value ?? null), JSON.stringify(options ?? {}))),
  writeBase64: async (path, base64, options) => JSON.parse(await __host_workspace_writeBase64(String(path), String(base64), JSON.stringify(options ?? {}))),
  delete: async (path) => JSON.parse(await __host_workspace_delete(String(path))),
};
globalThis.documents = {
  writeXlsx: async (path, spec) => JSON.parse(await __host_doc_writeXlsx(String(path), JSON.stringify(spec ?? {}))),
  readXlsx: async (source, options) => JSON.parse(await __host_doc_readXlsx(JSON.stringify(source ?? {}), JSON.stringify(options ?? {}))),
  writeCsv: async (path, spec) => JSON.parse(await __host_doc_writeCsv(String(path), JSON.stringify(spec ?? {}))),
  parseCsv: async (source, options) => JSON.parse(await __host_doc_parseCsv(JSON.stringify(source ?? {}), JSON.stringify(options ?? {}))),
  writeDocx: async (path, spec) => JSON.parse(await __host_doc_writeDocx(String(path), JSON.stringify(spec ?? {}))),
};
`;

const gate = workerGate(2, 8);

const BUSY = refusal('DOCUMENTS_BUSY', 'Other documents are being made; try again in a moment');

/** `running` ends with the program: its time limit, or the member stopping the reply. */
const runJob = async (job: DocumentJob, running: AbortSignal) => {
  const signal = AbortSignal.any([AbortSignal.timeout(JOB_TIMEOUT_MS), running]);

  const granted = await gate.acquire(signal);

  if (granted !== 'granted') return BUSY;

  const end = await runWorker(
    'documents.worker',
    { data: job, heapMb: JOB_HEAP_MB, signal },
    (message) => DocumentAnswer.safeParse(message),
  ).finally(gate.release);

  if (end.ended === 'aborted') return refusal('TIMEOUT', 'The document took too long');

  if (end.ended === 'busy') return BUSY;

  if (end.ended === 'out-of-memory') {
    return refusal('FILE_TOO_LARGE', 'The document is too large; use fewer rows or columns');
  }

  if (end.ended === 'failed' || !end.answer.success) {
    return refusal('DOCUMENT_FAILED', 'The document could not be read or written');
  }

  const answer = end.answer.data;

  return answer.kind === 'refused'
    ? refusal(answer.code, answer.message)
    : { ok: true as const, answer };
};

/** Answers with the refusal a host function's own input check threw. */
const refusing =
  <T>(host: (args: string[]) => Promise<T>) =>
  async (args: string[]) => {
    try {
      return await host(args);
    } catch (error) {
      if (error instanceof JobRefusal) return refusal(error.code, error.message);

      throw error;
    }
  };

const readJsonHelper = async (workspace: WorkspaceHandle, path: string) => {
  const read = await workspace.readText(path);

  if (!read.ok) return read;

  if (read.truncated) {
    return refusal('FILE_TOO_LARGE', `Workspace file ${read.path} is too large to parse as JSON`);
  }

  try {
    const data: unknown = JSON.parse(read.text);

    return { ok: true as const, path: read.path, fileId: read.fileId, data };
  } catch {
    return refusal('INVALID_JSON', `Workspace file ${read.path} is not valid JSON`);
  }
};

const readBase64Helper = async (workspace: WorkspaceHandle, path: string) => {
  const read = await workspace.readBytes(path);

  if (!read.ok) return read;

  if (read.body.length > WORKSPACE_LIMITS.maxBase64ReadBytes) {
    const maxMb = Math.round(WORKSPACE_LIMITS.maxBase64ReadBytes / (1024 * 1024));

    return refusal('FILE_TOO_LARGE', `readBase64 reads at most ${maxMb} MB`);
  }

  return {
    ok: true as const,
    path: read.path,
    fileId: read.entry.fileId,
    contentType: read.entry.contentType,
    size: read.entry.size,
    base64: read.body.toString('base64'),
  };
};

const writeBase64Helper = async (
  workspace: WorkspaceHandle,
  path: string,
  base64: string,
  optionsJson: string,
) => {
  const options = jsonInput(WriteOptions, optionsJson);
  const cleaned = base64.replace(/\s+/g, '');

  if (!BASE64_PATTERN.test(cleaned)) {
    return refusal('INVALID_INPUT', 'Value is not valid base64');
  }

  return workspace.writeBytes(path, Buffer.from(cleaned, 'base64'), options);
};

export const workspaceHost = (
  scope: FileAccessScope,
  workspace: WorkspaceHandle,
  signal: AbortSignal,
) => {
  const bytesOf = (source: z.infer<typeof StoredSource>) =>
    'path' in source
      ? workspace.readBytes(source.path)
      : readOwnFileBytes(scope, source.fileId, WORKSPACE_LIMITS.maxFileBytes);

  const write = async (path: string, contentType: string, job: DocumentJob) => {
    const made = await runJob(job, signal);

    if (!made.ok) return made;

    if (made.answer.kind !== 'file') throw new Error(`${job.op} made no file`);

    return workspace.writeBytes(path, Buffer.from(made.answer.bytes), {
      contentType,
      summary: made.answer.summary,
    });
  };

  const read = async (job: DocumentJob) => {
    const made = await runJob(job, signal);

    if (!made.ok) return made;

    if (made.answer.kind !== 'data') throw new Error(`${job.op} read no data`);

    return { ok: true as const, ...made.answer.data };
  };

  return {
    workspace_list: ([prefix = '']: string[]) => workspace.list(prefix || undefined),
    workspace_readText: ([path = '']: string[]) => workspace.readText(path),
    workspace_readJson: ([path = '']: string[]) => readJsonHelper(workspace, path),
    workspace_readBase64: ([path = '']: string[]) => readBase64Helper(workspace, path),
    workspace_writeText: refusing(async ([path = '', content = '', options = '{}']) =>
      workspace.writeText(path, content, jsonInput(WriteOptions, options)),
    ),
    workspace_writeJson: refusing(async ([path = '', json = 'null', options = '{}']) =>
      workspace.writeText(path, JSON.stringify(jsonInput(z.unknown(), json), null, 2), {
        contentType: 'application/json',
        ...jsonInput(WriteOptions, options),
      }),
    ),
    workspace_writeBase64: refusing(async ([path = '', base64 = '', options = '{}']) =>
      writeBase64Helper(workspace, path, base64, options),
    ),
    workspace_delete: ([path = '']: string[]) => workspace.remove(path),
    doc_writeXlsx: ([path = '', spec = '{}']: string[]) =>
      write(path, XLSX_MIME, { op: 'writeXlsx', spec }),
    doc_writeCsv: ([path = '', spec = '{}']: string[]) =>
      write(path, CSV_MIME, { op: 'writeCsv', spec }),
    doc_writeDocx: ([path = '', spec = '{}']: string[]) =>
      write(path, DOCX_MIME, { op: 'writeDocx', spec }),
    doc_readXlsx: refusing(async ([source = '{}', options = '{}']) => {
      const stored = await bytesOf(jsonInput(StoredSource, source));

      if (!stored.ok) return stored;

      return read({ op: 'readXlsx', bytes: new Uint8Array(stored.body), options });
    }),
    doc_parseCsv: refusing(async ([source = '{}', options = '{}']) => {
      const from = jsonInput(CsvSource, source);

      const stored =
        'text' in from ? { ok: true as const, body: Buffer.from(from.text) } : await bytesOf(from);

      if (!stored.ok) return stored;

      return read({ op: 'parseCsv', bytes: new Uint8Array(stored.body), options });
    }),
  };
};
