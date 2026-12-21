import { describe, expect, it } from 'vite-plus/test';
import { bugReportFields, bugReportForm } from '~/envFields';

const PATH = '/plugins/frontline/api/public/office-key/forms/bugs';

const FIELDS = { area: 'fArea', actual: 'fActual', expected: 'fExpected', steps: 'fSteps' };

describe('the bug report settings', () => {
  it('reads the form’s page from its API address', () => {
    expect(bugReportForm.parse(`https://office.example.com${PATH}`)).toEqual({
      endpoint: `https://office.example.com${PATH}`,
      url: 'https://office.example.com/plugins/frontline/forms/office-key/bugs',
    });
    expect(bugReportForm.parse('')).toBeUndefined();
    expect(bugReportFields.parse(JSON.stringify(FIELDS))).toEqual(FIELDS);
  });

  it.each([
    `http://office.example.com${PATH}`,
    `https://user:pass@office.example.com${PATH}`,
    `https://office.example.com${PATH}?next=1`,
    'https://office.example.com/plugins/frontline/forms/office-key/bugs',
    'not an address',
  ])('refuses %s', (address) => {
    expect(bugReportForm.safeParse(address).success).toBe(false);
  });

  it('refuses fields that are missing or unknown', () => {
    expect(bugReportFields.safeParse('{"area":"a"}').success).toBe(false);
    expect(bugReportFields.safeParse(JSON.stringify({ ...FIELDS, email: 'e' })).success).toBe(
      false,
    );
  });
});
