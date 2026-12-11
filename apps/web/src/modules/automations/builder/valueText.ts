import { textOf } from 'erxes-ui';
import { emailText, isEmailDocument } from '~/modules/email/emailDocument';
import { readableTemplate } from './templateText';
import type { FieldInfo } from './useAutomationFields';

export const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

export const truncate = (text: string, length = 60) =>
  text.length > length ? `${text.slice(0, length - 1)}…` : text;

export const valueText = (value: unknown, fields: FieldInfo[]): string => {
  if (Array.isArray(value)) return value.length ? plural(value.length, 'item') : '';

  if (isEmailDocument(value)) return emailText(value);

  if (typeof value === 'object' && value !== null) {
    const count = Object.keys(value).length;

    return count ? plural(count, 'field') : '';
  }

  if (value === true) return 'yes';

  if (value === false || value === undefined || value === null) return '';

  if (value === 'subject') return 'the record';

  return readableTemplate(textOf(value), fields);
};
