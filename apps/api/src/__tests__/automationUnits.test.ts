import {
  type ConditionRule,
  CORE_EVENT_TYPES,
  eventMoneySpec,
  formatMinorAmount,
} from '@erxes/core-contract';
import { describe, expect, it } from 'vite-plus/test';
import { localDay, nextMidnight } from '~/lib/orgTime';
import { daysToAnniversary, evaluateRule } from '~/modules/automations/conditions';
import { fillDocument } from '~/modules/automations/emailDocument';
import { nextOccurrence } from '~/modules/automations/schedule';
import { expressionText, render, renderText } from '~/modules/automations/templates';

/** Whether one rule on the date `d` holds. */
const holds = (op: ConditionRule['op'], value: unknown, d: string) =>
  evaluateRule({ path: 'd', op, value }, { d });

describe('relative dates in automation conditions', () => {
  const now = new Date();
  const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000).toISOString();

  it('within the last, more than ago, within the next, anniversaries', () => {
    expect(holds('within_last', { amount: 7, unit: 'days' }, daysAgo(3))).toBe(true);
    expect(holds('within_last', { amount: 7, unit: 'days' }, daysAgo(9))).toBe(false);
    expect(holds('more_than_ago', { amount: 1, unit: 'months' }, daysAgo(40))).toBe(true);
    expect(holds('within_next', { amount: 2, unit: 'weeks' }, daysAgo(-5))).toBe(true);

    // Born years ago, the day comes round in 3 days.
    const inThree = new Date(now.getTime() + 3 * 86_400_000);
    const birthday = `1990-${inThree.toISOString().slice(5, 10)}`;

    expect(daysToAnniversary(birthday, now)).toBe(3);
    expect(holds('anniversary_within', { amount: 7 }, birthday)).toBe(true);
    expect(holds('anniversary_within', { amount: 2 }, birthday)).toBe(false);
    // 29 February counts on 28 February in other years.
    expect(daysToAnniversary('2000-02-29', new Date(Date.UTC(2027, 1, 27)))).toBe(1);
  });
});

describe('automation templates', () => {
  const context = {
    subject: {
      firstName: 'bold',
      tags: ['a', 'b'],
      score: 4.56789,
      createdAt: '2026-01-31T10:00:00.000Z',
    },
    event: {},
    steps: {},
  };

  it('fills placeholders with filters, keeping types when the whole value is one placeholder', () => {
    expect(render('Hi {{subject.firstName | capitalize}}!', context)).toBe('Hi Bold!');
    expect(render('{{subject.lastName | default: "there"}}', context)).toBe('there');
    expect(render('{{subject.tags}}', context)).toEqual(['a', 'b']);
    expect(render('{{subject.tags | join: " / "}} ({{subject.tags | count}})', context)).toBe(
      'a / b (2)',
    );
    expect(render('{{subject.score | round: 2}}', context)).toBe(4.57);
    expect(render('{{subject.createdAt | add_days: 3 | date: "YYYY-MM-DD"}}', context)).toBe(
      '2026-02-03',
    );
    expect(render({ nested: ['{{subject.firstName | upper}}'] }, context)).toEqual({
      nested: ['BOLD'],
    });
    // Only known paths and filters: nothing else is read or run.
    expect(render('{{process.env.SECRET}}', context)).toBeNull();
    expect(() => render('{{subject.firstName | exec: "rm"}}', context)).toThrow(/Unknown filter/);
  });

  it('formats minor-unit money fields from event schemas and via the money filter', () => {
    expect(formatMinorAmount(3_300_000, 'MNT')).toBe('33,000.00');
    expect(formatMinorAmount(1250, 'USD')).toBe('12.50');
    expect(formatMinorAmount(500, 'JPY')).toBe('500');
    expect(formatMinorAmount(12_500, 'KWD')).toBe('12.500');

    expect(eventMoneySpec('core.payment.paid', 'amount')).toEqual({ currencyField: 'currency' });
    expect(eventMoneySpec('core.payment.paid', 'lines.0.unitPrice')).toEqual({
      currencyField: 'currency',
    });
    expect(eventMoneySpec('core.payment.paid', 'lines.0.quantity')).toBeNull();
    expect(eventMoneySpec('core.ebarimt.receipt_issued', 'totalAmount')).toEqual({
      currency: 'MNT',
    });
    expect(eventMoneySpec('core.product.updated', 'price')).toEqual({ currencyField: 'currency' });
    expect(eventMoneySpec('core.loyalty.changed', 'balance')).toBeNull();

    const paid = {
      event: {
        type: 'core.payment.paid',
        payload: {
          amount: 3_300_000,
          paidAmount: 3_000_000,
          pointsAmount: 300_000,
          currency: 'MNT',
          methodSplit: [{ method: 'qpay', amount: 3_000_000 }],
          lines: [{ name: 'Tea', quantity: 1, unitPrice: 3_300_000, amount: 3_300_000 }],
        },
      },
      subject: null,
      steps: {},
    };

    // Display text and expressionText auto-format schema-declared money fields without duplicating currency.
    expect(renderText('Total: {{event.payload.amount}} {{event.payload.currency}}', paid)).toBe(
      'Total: 33,000.00 MNT',
    );
    expect(expressionText('event.payload.lines.0.unitPrice', paid)).toBe('33,000.00');
    expect(expressionText('event.payload.lines.0.amount', paid)).toBe('33,000.00');
    expect(expressionText('event.payload.paidAmount', paid)).toBe('30,000.00');
    expect(expressionText('event.payload.pointsAmount', paid)).toBe('3,000.00');
    expect(expressionText('event.payload.methodSplit.0.amount', paid)).toBe('30,000.00');
    // Non-money numbers stay raw.
    expect(expressionText('event.payload.lines.0.quantity', paid)).toBe('1');
    // Explicit | money filter never double-divides and works on arbitrary paths & currencies.
    expect(expressionText('event.payload.amount | money', paid)).toBe('33,000.00');
    expect(expressionText('event.payload.lines.0.quantity | money: "JPY"', paid)).toBe('1');
    expect(render('{{event.payload.amount | money: "USD"}}', paid)).toBe('33,000.00');
    expect(renderText('{{event.payload.amount}}', paid)).toBe('33,000.00');
    // Structured/JSON render keeps raw minor units even inside strings unless | money is explicit.
    expect(
      render(
        {
          amount: '{{event.payload.amount}}',
          reference: 'payment-{{event.payload.amount}}',
          formatted: 'Paid {{event.payload.amount | money}}',
        },
        paid,
      ),
    ).toEqual({
      amount: 3_300_000,
      reference: 'payment-3300000',
      formatted: 'Paid 33,000.00',
    });
    expect(expressionText('event.payload.amount | round: 0', paid)).toBe('3300000');

    // Money metadata preserves InvoiceLine integer and MethodShare positive integer constraints.
    const validLine = {
      productId: null,
      name: 'Tea',
      quantity: 1,
      unitPrice: 3_300_000,
      amount: 3_300_000,
      plugin: null,
    };

    const basePaid = {
      invoiceId: 'inv-1',
      amount: 3_300_000,
      currency: 'MNT',
      method: 'card',
      methodSplit: [{ method: 'card', amount: 3_300_000 }],
      source: 'ecommerce',
      referenceType: 'order',
      referenceId: 'ord-1',
      metadata: {},
      lines: [validLine],
      pointsAmount: null,
      paidAmount: 3_300_000,
      gateway: null,
      settledFrom: null,
    };

    const paidEvent = CORE_EVENT_TYPES.find((event) => event.type === 'core.payment.paid');

    const paidPayload = paidEvent && 'payload' in paidEvent ? paidEvent.payload : null;

    expect(paidPayload?.safeParse(basePaid).success).toBe(true);
    expect(
      paidPayload?.safeParse({
        ...basePaid,
        lines: [{ ...validLine, amount: 12.5 }],
      }).success,
    ).toBe(false);
    expect(
      paidPayload?.safeParse({
        ...basePaid,
        methodSplit: [{ method: 'card', amount: 0 }],
      }).success,
    ).toBe(false);

    // Rich email documents format visible copy (variables, text, button labels) while keeping URLs raw.
    const filledDoc = fillDocument(
      {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Pay {{event.payload.amount}}',
                marks: [
                  {
                    type: 'link',
                    attrs: { href: 'https://example.com/pay?amount={{event.payload.amount}}' },
                  },
                ],
              },
            ],
          },
          {
            type: 'button',
            attrs: {
              text: 'Total {{event.payload.amount}}',
              url: 'https://example.com/button?amount={{event.payload.amount}}',
            },
          },
        ],
      },
      (expression, fallback, kind) =>
        expressionText(expression, paid, 'UTC', { formatMoney: kind === 'text' }).trim() ||
        fallback,
    );

    expect(filledDoc.content?.[0]?.content?.[0]).toMatchObject({
      text: 'Pay 33,000.00',
      marks: [{ type: 'link', attrs: { href: 'https://example.com/pay?amount=3300000' } }],
    });
    expect(filledDoc.content?.[1]).toMatchObject({
      type: 'button',
      attrs: {
        text: 'Total 33,000.00',
        url: 'https://example.com/button?amount=3300000',
      },
    });

    // Currencies with 0 or 3 decimals and fixed-MNT eBarimt receipts.
    expect(
      expressionText('event.payload.amount', {
        event: { type: 'core.payment.paid', payload: { amount: 500, currency: 'JPY' } },
      }),
    ).toBe('500');
    expect(
      expressionText('event.payload.price', {
        event: { type: 'core.product.updated', payload: { price: 12_500, currency: 'KWD' } },
      }),
    ).toBe('12.500');
    expect(
      expressionText('event.payload.totalAmount', {
        event: { type: 'core.ebarimt.receipt_issued', payload: { totalAmount: 3_300_000 } },
      }),
    ).toBe('33,000.00');
  });
});

describe('automation schedules', () => {
  it('finds the next time in the time zone: daily, weekly on weekdays, monthly, hourly', () => {
    const ub = 'Asia/Ulaanbaatar'; // UTC+8
    const after = new Date('2026-11-12T03:00:00Z'); // Thursday 11:00 in Ulaanbaatar

    expect(
      nextOccurrence({ kind: 'schedule', every: 'day', at: '09:00' }, ub, after).toISOString(),
    ).toBe('2026-11-13T01:00:00.000Z');
    expect(
      nextOccurrence({ kind: 'schedule', every: 'day', at: '12:00' }, ub, after).toISOString(),
    ).toBe('2026-11-12T04:00:00.000Z');
    expect(
      nextOccurrence(
        { kind: 'schedule', every: 'week', weekdays: [1], at: '09:00' },
        ub,
        after,
      ).toISOString(),
    ).toBe('2026-11-16T01:00:00.000Z');
    expect(
      nextOccurrence(
        { kind: 'schedule', every: 'month', dayOfMonth: 31, at: '09:00' },
        ub,
        after,
      ).toISOString(),
    ).toBe('2026-11-30T01:00:00.000Z');
    expect(
      nextOccurrence({ kind: 'schedule', every: 'hour', at: '00:15' }, ub, after).toISOString(),
    ).toBe('2026-11-12T03:15:00.000Z');
    // A half-hour zone: the minute is on its clock (UTC+5:30, :15 there is :45 in UTC).
    expect(
      nextOccurrence(
        { kind: 'schedule', every: 'hour', at: '00:15' },
        'Asia/Kolkata',
        after,
      ).toISOString(),
    ).toBe('2026-11-12T03:45:00.000Z');
    // A zone with summer time.
    expect(
      nextOccurrence(
        { kind: 'schedule', every: 'day', at: '09:00' },
        'Europe/Berlin',
        new Date('2026-07-01T12:00:00Z'),
      ).toISOString(),
    ).toBe('2026-07-02T07:00:00.000Z');
    // New York's clocks go back at 02:00 EDT on 2026-11-01: hourly runs keep an hour apart.
    const hourly = { kind: 'schedule', every: 'hour', at: '00:30' } as const;
    const firstOneThirty = new Date('2026-11-01T05:30:00Z'); // 01:30 EDT
    const secondOneThirty = nextOccurrence(hourly, 'America/New_York', firstOneThirty);

    expect(secondOneThirty.toISOString()).toBe('2026-11-01T06:30:00.000Z'); // 01:30 EST
    expect(nextOccurrence(hourly, 'America/New_York', secondOneThirty).toISOString()).toBe(
      '2026-11-01T07:30:00.000Z',
    );
    // A daily time the spring change skips (02:30 on 2026-03-08) runs at 03:30, once.
    expect(
      nextOccurrence(
        { kind: 'schedule', every: 'day', at: '02:30' },
        'America/New_York',
        new Date('2026-03-08T05:00:00Z'),
      ).toISOString(),
    ).toBe('2026-03-08T07:30:00.000Z');
  });

  it('knows an organisation’s day and its next midnight', () => {
    // 17:00 UTC is already the next day in Ulaanbaatar (UTC+8).
    const evening = new Date('2026-11-20T17:00:00Z');

    expect(localDay('UTC', evening)).toBe('2026-11-20');
    expect(localDay('Asia/Ulaanbaatar', evening)).toBe('2026-11-21');
    expect(nextMidnight('Asia/Ulaanbaatar', evening).toISOString()).toBe(
      '2026-11-21T16:00:00.000Z',
    );
    expect(nextMidnight('UTC', evening).toISOString()).toBe('2026-11-21T00:00:00.000Z');
    // Across a year's end.
    expect(nextMidnight('Asia/Ulaanbaatar', new Date('2026-12-31T15:00:00Z')).toISOString()).toBe(
      '2026-12-31T16:00:00.000Z',
    );
  });
});
