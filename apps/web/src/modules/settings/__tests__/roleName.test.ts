import { describe, expect, it } from 'vite-plus/test';
import { roleName } from '../agents/roleName';

describe('the role a job makes', () => {
  it.each([
    [
      'Each morning, check unpaid invoices and remind the owner of each one.',
      'Unpaid invoice checker',
    ],
    ['Review new leads', 'Lead reviewer'],
    ["Summarize yesterday's sales for the team", 'Sales reporter'],
    ['Summarise new companies every week', 'Company reporter'],
    ['Sends VIP customers a birthday note', 'Birthday note sender'],
    ['Tracking late deliveries', 'Late delivery tracker'],
    ['Sales report every Monday', 'Sales reporter'],
    ['Invoices and payments', 'Invoice assistant'],
  ])('names "%s" the %s', (job, role) => {
    expect(roleName(job)).toBe(role);
  });

  it.each([
    [
      'Өглөө бүр төлөгдөөгүй нэхэмжлэхийг шалгаад хариуцагчид нь сануул.',
      'Төлөгдөөгүй нэхэмжлэхийг шалгагч',
    ],
    ['Шинэ захиалгыг нэгтгэж илгээ', 'Захиалгыг нэгтгэгч'],
  ])('names "%s" the %s', (job, role) => {
    expect(roleName(job)).toBe(role);
  });

  it('names nothing while the job says no work', () => {
    expect(roleName('')).toBeNull();
    expect(roleName('every day')).toBeNull();
    expect(roleName('Бидэнд туслаарай')).toBeNull();
  });
});
