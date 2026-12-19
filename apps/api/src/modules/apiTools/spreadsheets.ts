import { unzipSync, zipSync } from 'fflate';
import readXlsxFile, { type CellValue as ReadCellValue } from 'read-excel-file/node';
import writeXlsxFile, {
  type Cell,
  type CellObject,
  type Row,
  type Sheet,
} from 'write-excel-file/node';
import { z } from 'zod';
import {
  type DocumentAnswer,
  JobRefusal,
  jsonInput,
  MAX_COLUMNS,
  MAX_TOTAL_ROWS,
} from './documentJob.ts';

const MAX_SHEETS = 10;

const DEFAULT_ROWS = 5_000;

const MAX_UNZIPPED_BYTES = 32 * 1024 * 1024;

const MAX_ZIP_ENTRIES = 2_000;

const Align = z.union([z.literal('left'), z.literal('center'), z.literal('right')]);

const CellType = z.union([
  z.literal('string'),
  z.literal('number'),
  z.literal('boolean'),
  z.literal('date'),
  z.literal('formula'),
]);

const PrimitiveCell = z.union([z.string(), z.number(), z.boolean(), z.null()]);

const RichCell = z.object({
  value: PrimitiveCell,
  type: CellType.optional(),
  format: z.string().max(64).optional(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  align: Align.optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  backgroundColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  wrap: z.boolean().optional(),
});

const SheetCell = z.union([PrimitiveCell, RichCell]);

const SheetSpec = z.object({
  name: z.string().trim().min(1).max(31).optional(),
  headers: z.array(z.string().max(500)).max(MAX_COLUMNS).optional(),
  rows: z.array(z.array(SheetCell).max(MAX_COLUMNS)).max(MAX_TOTAL_ROWS),
  columns: z
    .array(z.object({ width: z.number().min(1).max(200).optional() }))
    .max(MAX_COLUMNS)
    .optional(),
  freezeHeader: z.boolean().optional(),
});

const WriteXlsxSpec = z.object({
  sheets: z.array(SheetSpec).min(1).max(MAX_SHEETS),
  summary: z.string().trim().max(200).optional(),
});

const ReadXlsxOptions = z.object({
  sheet: z.union([z.string().trim().min(1).max(31), z.int().min(1).max(100)]).optional(),
  maxRows: z.int().min(1).max(MAX_TOTAL_ROWS).optional(),
});

const styleOf = (cell: z.infer<typeof RichCell>): Partial<CellObject> => {
  const style: Partial<CellObject> = {};

  if (cell.format) style.format = cell.format;

  if (cell.bold) style.fontWeight = 'bold';

  if (cell.italic) style.fontStyle = 'italic';

  if (cell.align) style.align = cell.align;

  if (cell.color) style.textColor = cell.color;

  if (cell.backgroundColor) style.backgroundColor = cell.backgroundColor;

  if (typeof cell.wrap === 'boolean') style.wrap = cell.wrap;

  return style;
};

const toDate = (value: string | number | boolean | null): Date => {
  if (typeof value !== 'string' && typeof value !== 'number') {
    throw new JobRefusal(
      'INVALID_INPUT',
      'Date cell value must be an ISO date string or timestamp',
    );
  }

  const parsed = new Date(value);

  if (Number.isNaN(parsed.getTime())) {
    throw new JobRefusal('INVALID_INPUT', `Invalid date value: ${String(value)}`);
  }

  return parsed;
};

const typedCell = (cell: z.infer<typeof RichCell>): CellObject => {
  const style = styleOf(cell);

  if (cell.value === null) return { value: '', type: String, ...style };

  switch (cell.type) {
    case 'formula':
      return { value: String(cell.value), type: 'Formula', ...style };
    case 'date':
      return {
        value: toDate(cell.value),
        type: Date,
        format: cell.format ?? 'yyyy-mm-dd',
        ...style,
      };
    case 'number': {
      const numeric = typeof cell.value === 'number' ? cell.value : Number(cell.value);

      if (!Number.isFinite(numeric)) {
        throw new JobRefusal('INVALID_INPUT', `Invalid number value: ${String(cell.value)}`);
      }

      return { value: numeric, type: Number, ...style };
    }

    case 'boolean':
      return { value: Boolean(cell.value), type: Boolean, ...style };
    case 'string':
      return { value: String(cell.value), type: String, ...style };
    case undefined:
      if (typeof cell.value === 'number') return { value: cell.value, type: Number, ...style };

      if (typeof cell.value === 'boolean') return { value: cell.value, type: Boolean, ...style };

      return { value: cell.value, type: String, ...style };
  }
};

const toExcelCell = (input: z.infer<typeof SheetCell>): Cell => {
  if (input === null) return { value: '', type: String };

  if (typeof input === 'number') return { value: input, type: Number };

  if (typeof input === 'boolean') return { value: input, type: Boolean };

  if (typeof input === 'string') return { value: input, type: String };

  return typedCell(input);
};

const toExcelSheet = (sheet: z.infer<typeof SheetSpec>): Sheet<Buffer> => {
  const data: Row[] = [
    ...(sheet.headers
      ? [sheet.headers.map((value): CellObject => ({ value, type: String, fontWeight: 'bold' }))]
      : []),
    ...sheet.rows.map((row) => row.map(toExcelCell)),
  ];

  return {
    data,
    ...(sheet.name ? { sheet: sheet.name } : {}),
    ...(sheet.columns ? { columns: sheet.columns } : {}),
    ...(sheet.headers && sheet.freezeHeader !== false ? { stickyRowsCount: 1 } : {}),
  };
};

const readCellOut = (value: ReadCellValue | null | undefined): string | number | boolean | null => {
  if (value === null || value === undefined) return null;

  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }

  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();

  return null;
};

/**
 * Unpacks the file with a limit on what it may grow to, and packs it again without compression:
 * the reader allocates whatever size a file's headers claim, outside the worker's heap limit.
 */
const boundedZip = (bytes: Uint8Array) => {
  const seen = { bytes: 0, entries: 0 };

  const entries = unzipSync(bytes, {
    filter: ({ originalSize }) => {
      seen.bytes += originalSize;
      seen.entries += 1;

      if (seen.bytes > MAX_UNZIPPED_BYTES || seen.entries > MAX_ZIP_ENTRIES) {
        throw new JobRefusal('FILE_TOO_LARGE', 'The spreadsheet is too large to read');
      }

      return true;
    },
  });

  return Buffer.from(zipSync(entries, { level: 0 }));
};

export const writeXlsx = async (raw: string): Promise<DocumentAnswer> => {
  const { sheets, summary } = jsonInput(WriteXlsxSpec, raw);

  const totalRows = sheets.reduce(
    (sum, sheet) => sum + sheet.rows.length + (sheet.headers ? 1 : 0),
    0,
  );

  if (totalRows > MAX_TOTAL_ROWS) {
    throw new JobRefusal(
      'INVALID_INPUT',
      `Excel files can contain at most ${MAX_TOTAL_ROWS} rows in all`,
    );
  }

  return {
    kind: 'file',
    bytes: new Uint8Array(await writeXlsxFile(sheets.map(toExcelSheet)).toBuffer()),
    summary,
  };
};

export const readXlsx = async (bytes: Uint8Array, raw: string): Promise<DocumentAnswer> => {
  const { sheet: wanted, maxRows = DEFAULT_ROWS } = jsonInput(ReadXlsxOptions, raw);
  const loaded = await readXlsxFile(boundedZip(bytes));

  const selected = loaded.filter(
    ({ sheet }, index) => wanted === undefined || wanted === sheet || wanted === index + 1,
  );

  if (!selected.length) {
    const names = loaded.map(({ sheet }) => sheet).join(', ');

    throw new JobRefusal('SHEET_NOT_FOUND', `No such sheet; the file has: ${names}`);
  }

  const sheets = selected.map(({ sheet, data }) => ({
    name: sheet,
    rows: data.slice(0, maxRows).map((row) => row.map(readCellOut)),
    totalRows: data.length,
    truncated: data.length > maxRows,
  }));

  return { kind: 'data', data: { sheets } };
};
