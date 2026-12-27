import { describe, expect, it } from 'vite-plus/test';
import { ValidationStatus } from '../../../types/ValidationStatus';
import { formatEmails } from './formatEmails';
import { formatPhones } from './formatPhones';

describe('contact display fields', () => {
  it('keeps the primary email first and the first occurrence of each additional address', () => {
    const primary = 'main@example.org';
    const other = 'other@example.org';
    const status = ValidationStatus.Valid;
    expect(formatEmails(primary, [other, primary, other], status)).toEqual([
      { email: primary, status, isPrimary: true },
      { email: other, status },
    ]);
    expect(formatEmails('', [other, other], status)).toEqual([{ email: other, status }]);
    expect(formatEmails('', [])).toEqual([]);
  });

  it('does not transfer the primary phone verification to other numbers', () => {
    const primary = '+12025550101';
    const other = '+12025550102';
    expect(formatPhones(primary, [other, primary, other], ValidationStatus.Valid)).toEqual([
      { phone: primary, status: ValidationStatus.Valid, isPrimary: true },
      { phone: other, status: ValidationStatus.Invalid },
    ]);
    expect(formatPhones('', [other, other])).toEqual([
      { phone: other, status: ValidationStatus.Invalid },
    ]);
    expect(formatPhones('', [])).toEqual([]);
  });
});
