import type { TransferColumn, TransferRecordType } from '@erxes/core-contract';
import type { Db } from '@erxes/core-db';
import { z } from 'zod';
import { type DataColumnField, dataColumns } from './dataColumns';
import { type CoreRecordType, isCoreType, pluginTransfer } from './pluginTransfer';

export interface Column extends TransferColumn {
  /** Other header names that mean this column (auto-mapping), lower case. */
  aliases: string[];
  /** Data Extensions fields (`data.<key>`): the field, for converting cells. */
  dataField?: DataColumnField;
}

const column = (key: string, label: string, extra: Partial<Column> = {}): Column => ({
  key,
  label,
  group: 'fields',
  importable: true,
  exportable: true,
  default: true,
  aliases: [],
  ...extra,
});

const COMPANY_COLUMNS: Column[] = [
  column('id', 'ID', { importable: true, default: false, aliases: ['_id'] }),
  column('primaryName', 'Name', {
    aliases: ['name', 'company', 'company name', 'нэр', 'байгууллага', 'компани'],
  }),
  column('names', 'Other names', { default: false, aliases: ['aliases', 'бусад нэр'] }),
  column('primaryEmail', 'Email', {
    aliases: ['email', 'e-mail', 'mail', 'имэйл', 'и-мэйл', 'цахим шуудан'],
  }),
  column('emails', 'Other emails', { default: false }),
  column('primaryPhone', 'Phone', {
    aliases: ['phone', 'mobile', 'tel', 'утас', 'утасны дугаар'],
  }),
  column('phones', 'Other phones', { default: false }),
  column('website', 'Website', { aliases: ['url', 'web', 'site', 'вэб'] }),
  column('industry', 'Industry', { aliases: ['салбар'] }),
  column('size', 'Employees', { aliases: ['size', 'employee count', 'ажилчдын тоо'] }),
  column('businessType', 'Business type', { default: false }),
  column('code', 'Code', { default: false, aliases: ['код'] }),
  column('registrationNumber', 'Register number', {
    aliases: ['register', 'registration number', 'регистр', 'регистрийн дугаар'],
  }),
  column('description', 'Description', { default: false, aliases: ['notes', 'тайлбар'] }),
];

const customerColumns = (recordType: CoreRecordType): Column[] => [
  column('id', 'ID', { importable: true, default: false, aliases: ['_id'] }),
  column('name', 'Full name', {
    exportable: false,
    aliases: ['full name', 'name', 'нэр', 'бүтэн нэр'],
  }),
  column('firstName', 'First name', { aliases: ['first', 'given name', 'нэр'] }),
  column('middleName', 'Middle name', { default: false }),
  column('lastName', 'Last name', { aliases: ['last', 'surname', 'family name', 'овог'] }),
  column('primaryEmail', 'Email', {
    aliases: ['email', 'e-mail', 'mail', 'имэйл', 'и-мэйл', 'цахим шуудан'],
  }),
  column('emails', 'Other emails', { default: false }),
  column('primaryPhone', 'Phone', {
    aliases: ['phone', 'mobile', 'tel', 'утас', 'утасны дугаар'],
  }),
  column('phones', 'Other phones', { default: false }),
  ...(recordType === 'customer'
    ? [
        column('state', 'State', {
          default: false,
          aliases: ['type', 'lead or customer', 'төлөв'],
        }),
      ]
    : []),
  column('birthDate', 'Birthday', {
    default: false,
    aliases: ['birth date', 'date of birth', 'dob', 'төрсөн өдөр'],
  }),
  column('position', 'Position', {
    default: false,
    aliases: ['title', 'job title', 'албан тушаал'],
  }),
  column('department', 'Department', { default: false, aliases: ['хэлтэс'] }),
  column('code', 'Code', { default: false, aliases: ['код'] }),
  column('description', 'Description', { default: false, aliases: ['notes', 'тайлбар'] }),
];

const relationColumns = (isCompany: boolean): Column[] => [
  column('owner', 'Owner', {
    group: 'relations',
    aliases: ['owner email', 'assignee', 'хариуцагч'],
  }),
  column('tags', 'Tags', { group: 'relations', aliases: ['tag', 'labels', 'шошго'] }),
  ...(isCompany
    ? [
        column('customerCount', 'Customers', {
          group: 'relations',
          importable: false,
          default: false,
        }),
      ]
    : [
        column('companies', 'Companies', {
          group: 'relations',
          aliases: ['company', 'organization', 'байгууллага', 'компани'],
        }),
      ]),
  column('createdAt', 'Created', {
    default: false,
    aliases: ['created at', 'created date', 'date created', 'үүсгэсэн огноо', 'бүртгэсэн огноо'],
  }),
  column('updatedAt', 'Updated', { importable: false, default: false }),
];

/** A plugin's records: the columns its manifest declares. */
const pluginColumns = async (client: Db, recordType: TransferRecordType) =>
  (await pluginTransfer(client, recordType)).columns.map(({ aliases, ...rest }) =>
    column(rest.key, rest.label, {
      ...rest,
      aliases: (aliases ?? []).map((alias) => alias.toLowerCase()),
    }),
  );

/**
 * Everything a list can import and export, in export order. For customers,
 * leads and companies: `name` (customers) splits into first and last name on
 * import; `owner` is an email; `tags` and `companies` are names, `;`-separated.
 * A plugin's records have the columns its manifest declares.
 */
export const transferColumns = async (
  client: Db,
  recordType: TransferRecordType,
): Promise<Column[]> => {
  if (!isCoreType(recordType)) return pluginColumns(client, recordType);

  const isCompany = recordType === 'company';

  return [
    ...(isCompany ? COMPANY_COLUMNS : customerColumns(recordType)),
    ...(await dataColumns(client, recordType)),
    ...relationColumns(isCompany),
  ];
};

const normalize = (value: string) => value.toLowerCase().replace(/[\s_\-.:]+/g, '');

/**
 * Suggests a field for each header: the key, the label, then the aliases
 * (case, spaces and punctuation ignored); each field at most once.
 */
export const suggestMapping = (headers: string[], columns: Column[]): Record<string, string> => {
  const importable = columns.filter((item) => item.importable);
  const taken = new Set<string>();
  const mapping: Record<string, string> = {};

  // Exact key or label first (so "Name" for companies wins over aliases), then aliases.
  for (const pass of [(item: Column) => [item.key, item.label], (item: Column) => item.aliases]) {
    headers.forEach((header, index) => {
      if (mapping[String(index)] || !header.trim()) return;

      const wanted = normalize(header);

      const match = importable.find(
        (item) => !taken.has(item.key) && pass(item).some((name) => normalize(name) === wanted),
      );

      if (match) {
        mapping[String(index)] = match.key;
        taken.add(match.key);
      }
    });
  }

  return mapping;
};

// ─── Cells → values ─────────────────────────────────────────────────────────

export class CellError extends Error {}

/** `a; b, c` → ['a', 'b', 'c'] (also new lines). */
export const splitList = (value: string) =>
  value
    .split(/[;,\n]/)
    .map((item) => item.trim())
    .filter(Boolean);

const YEAR_FIRST = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/;
const DAY_FIRST = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/;

/**
 * Midnight UTC of the day the whole text names (`2024-03-05`, `2024/3/5`, `2024.03.05`,
 * `05.03.2024`, `05/03/2024`, day first); null for any other text, a day the calendar
 * lacks (`2024-02-30`) or a year before 1000.
 */
const dayOf = (text: string): Date | null => {
  const ymd = YEAR_FIRST.exec(text);
  const dmy = ymd ? null : DAY_FIRST.exec(text);
  const parts = ymd ? [ymd[1], ymd[2], ymd[3]] : dmy ? [dmy[3], dmy[2], dmy[1]] : null;

  if (!parts) return null;

  const [year, month, day] = parts.map(Number);

  if (year === undefined || month === undefined || day === undefined || year < 1000) return null;

  // setUTCFullYear, unlike Date.UTC, keeps a year as written.
  const date = new Date(0);

  date.setUTCFullYear(year, month - 1, day);

  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date : null;
};

const DateTime = z.iso.datetime({ local: true, offset: true });

/** The moment an ISO time names (`2024-03-05T10:00:00Z`; UTC without an offset), else null. */
const instantOf = (text: string): Date | null => {
  if (!DateTime.safeParse(text).success || !dayOf(text.slice(0, 10))) return null;

  const time = new Date(/(?:Z|[+-]\d{2}(?::?\d{2})?)$/i.test(text) ? text : `${text}Z`);

  return Number.isNaN(time.getTime()) ? null : time;
};

/** YYYY-MM-DD from a date `dayOf` reads, or the date of an ISO time. */
export const parseDate = (value: string): string => {
  const text = value.trim();
  const day = dayOf(text) ?? (instantOf(text) ? dayOf(text.slice(0, 10)) : null);

  if (!day) throw new CellError(`“${text}” is not a date (use YYYY-MM-DD)`);

  return day.toISOString().slice(0, 10);
};

/**
 * A moment in the past: an ISO time (`2024-03-05T10:00:00Z`, `2024-03-05 10:00`; UTC
 * without an offset) or a date `dayOf` reads (midnight UTC).
 */
export const parseTime = (value: string): Date => {
  const text = value.trim();
  const time = dayOf(text) ?? instantOf(text.replace(' ', 'T'));

  if (!time) throw new CellError(`“${text}” is not a date (use YYYY-MM-DD or an ISO time)`);

  if (time.getTime() > Date.now()) throw new CellError(`“${text}” is in the future`);

  return time;
};

const YES = new Set(['yes', 'y', 'true', '1', 'тийм', 'үнэн', 'x', '✓']);
const NO = new Set(['no', 'n', 'false', '0', 'үгүй', 'худал']);

export const parseBoolean = (value: string) => {
  const text = value.trim().toLowerCase();

  if (YES.has(text)) return true;

  if (NO.has(text)) return false;

  throw new CellError(`“${value}” is not yes or no`);
};

export const parseNumber = (value: string) => {
  const number = Number(value.replace(/[\s,]/g, ''));

  if (!Number.isFinite(number)) throw new CellError(`“${value}” is not a number`);

  return number;
};

/** A stored value as one cell. */
export const valueCell = (value: unknown): string | number => {
  if (Array.isArray(value)) return value.join('; ');

  if (value === true) return 'yes';

  if (value === false) return 'no';

  if (typeof value === 'number') return value;

  if (value === null || value === undefined) return '';

  return typeof value === 'string' ? value : JSON.stringify(value);
};
