import { parse } from 'csv-parse/sync';
import { stringify } from 'csv-stringify/sync';
import { OfficeParser } from 'officeparser';
import { parentPort, workerData } from 'node:worker_threads';
import { z } from 'zod';
import { defuse } from '../../lib/csv.ts';
import {
  type DocumentAnswer,
  DocumentJob,
  JobRefusal,
  jsonInput,
  MAX_COLUMNS,
  MAX_TOTAL_ROWS,
} from './documentJob.ts';
import { readXlsx, writeXlsx } from './spreadsheets.ts';

const MAX_DATA_JSON_CHARS = 5_000_000;

const DEFAULT_ROWS = 5_000;

const Summary = z.string().trim().max(200).optional();

const CsvCell = z.union([z.string(), z.number(), z.boolean(), z.null()]);

const WriteCsvSpec = z.object({
  headers: z.array(z.string().max(500)).max(MAX_COLUMNS).optional(),
  rows: z.array(z.array(CsvCell).max(MAX_COLUMNS)).max(MAX_TOTAL_ROWS),
  bom: z.boolean().optional(),
  summary: Summary,
});

const ParseCsvOptions = z.object({
  columns: z.boolean().optional(),
  delimiter: z.string().length(1).optional(),
  maxRows: z.int().min(1).max(MAX_TOTAL_ROWS).optional(),
});

const WriteDocxSpec = z.object({
  markdown: z.string().trim().min(1).max(500_000),
  summary: Summary,
});

const csvCellText = (cell: z.infer<typeof CsvCell>) => {
  if (cell === null) return '';

  return typeof cell === 'string' ? defuse(cell) : String(cell);
};

const writeCsv = (raw: string): DocumentAnswer => {
  const { headers, rows, bom, summary } = jsonInput(WriteCsvSpec, raw);

  const csv = stringify([
    ...(headers ? [headers.map(defuse)] : []),
    ...rows.map((row) => row.map(csvCellText)),
  ]);

  return { kind: 'file', bytes: Buffer.from(bom === false ? csv : `\uFEFF${csv}`), summary };
};

const parseCsv = (bytes: Uint8Array, raw: string): DocumentAnswer => {
  const { columns = true, delimiter, maxRows = DEFAULT_ROWS } = jsonInput(ParseCsvOptions, raw);

  const all: unknown[] = parse(Buffer.from(bytes), {
    bom: true,
    skip_empty_lines: true,
    relax_column_count: true,
    columns,
    ...(delimiter ? { delimiter } : {}),
  });

  return {
    kind: 'data',
    data: { rows: all.slice(0, maxRows), totalRows: all.length, truncated: all.length > maxRows },
  };
};

const writeDocx = async (raw: string): Promise<DocumentAnswer> => {
  const { markdown, summary } = jsonInput(WriteDocxSpec, raw);

  const ast = await OfficeParser.parseOffice(Buffer.from(markdown), {
    fileType: 'md',
    allowRemoteAssets: false,
  });

  const { value } = await ast.to('docx');

  return { kind: 'file', bytes: z.instanceof(Uint8Array).parse(value), summary };
};

const run = (job: DocumentJob): DocumentAnswer | Promise<DocumentAnswer> => {
  switch (job.op) {
    case 'writeXlsx':
      return writeXlsx(job.spec);
    case 'writeCsv':
      return writeCsv(job.spec);
    case 'writeDocx':
      return writeDocx(job.spec);
    case 'readXlsx':
      return readXlsx(job.bytes, job.options);
    case 'parseCsv':
      return parseCsv(job.bytes, job.options);
  }
};

const answerOf = async (job: DocumentJob): Promise<DocumentAnswer> => {
  try {
    const answer = await run(job);

    if (answer.kind === 'data' && JSON.stringify(answer.data).length > MAX_DATA_JSON_CHARS) {
      throw new JobRefusal(
        'OUTPUT_TOO_LARGE',
        'Too much to return at once; pass a smaller maxRows',
      );
    }

    return answer;
  } catch (error) {
    if (error instanceof JobRefusal) {
      return { kind: 'refused', code: error.code, message: error.message };
    }

    const reason = error instanceof Error ? error.message : String(error);

    return {
      kind: 'refused',
      code: 'DOCUMENT_FAILED',
      message: `The document could not be read or written: ${reason.slice(0, 200)}`,
    };
  }
};

void answerOf(DocumentJob.parse(workerData)).then((answer) => parentPort?.postMessage(answer, []));
