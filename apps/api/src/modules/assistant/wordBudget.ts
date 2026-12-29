import { z } from 'zod';
import { stripUiBlocks, uiParts } from './ui';

/** Normal visible word target for chat replies (prose + words inside A2UI components). */
export const CHAT_WORD_TARGET = 10;

/** Hard visible word ceiling for chat replies (prose + words inside A2UI components). */
export const CHAT_WORD_LIMIT = 100;

export const WORD_LIMIT_CHECK = '[Word limit]';

const WORD_RE = /[\p{L}\p{N}]+(?:['’.-][\p{L}\p{N}]+)*/gu;
const REF_RE = /\[\[ref:[^\]]+\]\]/g;
const MD_LINK_RE = /\[([^\]]+)\]\([^)]+\)/g;

/** Counts visible words across scripts; record refs count as 1 word and link URLs are excluded. */
export const countWords = (text: string) => {
  const cleaned = text.replace(REF_RE, ' ref ').replace(MD_LINK_RE, ' $1 ');

  return cleaned.match(WORD_RE)?.length ?? 0;
};

const RecordObj = z.record(z.string(), z.unknown());
const StringArray = z.array(z.string());
const TableRows = z.array(z.array(z.string()));
const LiteralString = z.object({ literalString: z.string() });
const PathRef = z.union([z.object({ '@path': z.string() }), z.object({ path: z.string() })]);

const FormatString = z.union([
  z.object({ '@call': z.literal('formatString'), args: z.object({ value: z.string() }) }),
  z.object({ call: z.literal('formatString'), args: z.object({ value: z.string() }) }),
]);

const resolvePath = (dataModel: unknown, pointer: string): string | null => {
  const parts = pointer.split('/').filter(Boolean);
  let current: unknown = dataModel;

  for (const part of parts) {
    if (Array.isArray(current)) {
      const index = Number(part);

      if (!Number.isInteger(index) || index < 0 || index >= current.length) return null;

      current = current[index];
      continue;
    }

    const parsed = RecordObj.safeParse(current);

    if (!parsed.success) return null;

    current = parsed.data[part];
  }

  return typeof current === 'string' ? current : null;
};

const dynamicTexts = (value: unknown, dataModel: unknown): string[] => {
  if (typeof value === 'string') return [value];

  const literal = LiteralString.safeParse(value);

  if (literal.success) return [literal.data.literalString];

  const ref = PathRef.safeParse(value);

  if (ref.success) {
    const pointer = '@path' in ref.data ? ref.data['@path'] : ref.data.path;
    const resolved = resolvePath(dataModel, pointer);

    return resolved === null ? [] : [resolved];
  }

  const formatted = FormatString.safeParse(value);

  if (formatted.success) {
    return [
      formatted.data.args.value.replace(/\$\{([^}]+)\}/g, (_, pointer: string) => {
        const resolved = resolvePath(dataModel, pointer.trim());

        return resolved ?? ' value ';
      }),
    ];
  }

  return [];
};

const SCALAR_KEYS = [
  'text',
  'title',
  'label',
  'placeholder',
  'change',
  'caption',
  'hint',
  'note',
  'role',
  'schedule',
  'nextRun',
  'unit',
] as const;

const OBJECT_ARRAYS: readonly { key: string; fields: readonly string[] }[] = [
  { key: 'columns', fields: ['label'] },
  { key: 'series', fields: ['name'] },
  { key: 'steps', fields: ['text', 'title', 'note'] },
  { key: 'options', fields: ['label', 'hint'] },
  { key: 'tabs', fields: ['title'] },
];

const nestedTexts = (component: Record<string, unknown>, dataModel: unknown): string[] => {
  const texts: string[] = [];

  for (const key of ['items', 'labels'] as const) {
    const list = StringArray.safeParse(component[key]);

    if (list.success) texts.push(...list.data);
  }

  const rows = TableRows.safeParse(component.rows);

  if (rows.success) {
    for (const row of rows.data) texts.push(...row);
  }

  for (const { key, fields } of OBJECT_ARRAYS) {
    const arr = Array.isArray(component[key]) ? component[key] : [];

    for (const item of arr) {
      const parsed = RecordObj.safeParse(item);

      if (!parsed.success) continue;

      for (const field of fields) texts.push(...dynamicTexts(parsed.data[field], dataModel));
    }
  }

  if (Array.isArray(component.branches)) {
    for (const branch of component.branches) {
      const parsed = RecordObj.safeParse(branch);

      if (!parsed.success) continue;

      texts.push(...dynamicTexts(parsed.data.label, dataModel));

      const steps = Array.isArray(parsed.data.steps) ? parsed.data.steps : [];

      for (const step of steps) {
        const parsedStep = RecordObj.safeParse(step);

        if (parsedStep.success) texts.push(...dynamicTexts(parsedStep.data.text, dataModel));
      }
    }
  }

  return texts;
};

const componentVisibleTexts = (
  component: Record<string, unknown>,
  dataModel: unknown,
): string[] => {
  const kind = typeof component.component === 'string' ? component.component : '';
  const texts: string[] = [];

  for (const key of SCALAR_KEYS) texts.push(...dynamicTexts(component[key], dataModel));

  if (kind !== 'Icon') texts.push(...dynamicTexts(component.name, dataModel));

  if (kind === 'Stat' || kind === 'TextField')
    texts.push(...dynamicTexts(component.value, dataModel));

  texts.push(...nestedTexts(component, dataModel));

  return texts;
};

const CreateSurface = z.object({
  createSurface: z.object({
    components: z.array(RecordObj).optional(),
    dataModel: z.unknown().optional(),
  }),
});

const UpdateComponents = z.object({
  updateComponents: z.object({
    components: z.array(RecordObj),
  }),
});

const a2uiWords = (messages: readonly unknown[]) => {
  let words = 0;
  let dataModel: unknown;

  for (const message of messages) {
    const created = CreateSurface.safeParse(message);

    if (created.success) {
      if (created.data.createSurface.dataModel !== undefined) {
        dataModel = created.data.createSurface.dataModel;
      }

      for (const component of created.data.createSurface.components ?? []) {
        for (const text of componentVisibleTexts(component, dataModel)) words += countWords(text);
      }

      continue;
    }

    const updated = UpdateComponents.safeParse(message);

    if (!updated.success) continue;

    for (const component of updated.data.updateComponents.components) {
      for (const text of componentVisibleTexts(component, dataModel)) words += countWords(text);
    }
  }

  return words;
};

/**
 * Counts visible words in an agent reply: prose outside `<a2ui>` plus visible text rendered inside
 * A2UI components. A2UI component syntax, layout structure, IDs, and URLs are not counted.
 */
export const visibleWordCount = (reply: string) => {
  try {
    let prose = 0;
    let ui = 0;

    for (const part of uiParts(reply)) {
      if (part.type === 'text') prose += countWords(part.text);
      else ui += a2uiWords(part.a2ui);
    }

    return { total: prose + ui, prose, ui };
  } catch {
    const prose = countWords(stripUiBlocks(reply));

    return { total: prose, prose, ui: 0 };
  }
};
