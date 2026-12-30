import { CORE_EVENT_TYPES, eventMoneySpec, formatMinorAmount } from '@erxes/core-contract';
import { describe, expect, it } from 'vite-plus/test';
import { fillDocument } from '~/modules/automations/emailDocument';
import { expressionText, render, renderText } from '~/modules/automations/templates';

const paid = {
  event: {
    type: 'core.payment.paid',
    payload: {
      amount: 3_300_000,
      paidAmount: 3_000_000,
      pointsAmount: 300_000,
      currency: 'MNT',
      methodSplit: [{ method: 'card', amount: 3_000_000 }],
      lines: [{ name: 'Tea', quantity: 1, unitPrice: 3_300_000, amount: 3_300_000 }],
    },
  },
  subject: null,
  steps: {},
};

describe('automation money formatting', () => {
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

    // Display text and expressionText auto-format schema-declared money fields without duplicating currency.
    expect(renderText('Total: {{event.payload.amount}} {{event.payload.currency}}', paid)).toBe(
      'Total: 33,000.00 MNT',
    );
    expect(expressionText('event.payload.lines.0.unitPrice', paid)).toBe('33,000.00');
    expect(expressionText('event.payload.lines.0.amount', paid)).toBe('33,000.00');
    expect(expressionText('event.payload.paidAmount', paid)).toBe('30,000.00');
    expect(expressionText('event.payload.pointsAmount', paid)).toBe('3,000.00');
    expect(expressionText('event.payload.methodSplit.0.amount', paid)).toBe('30,000.00');
    expect(expressionText('event.payload.lines.0.quantity', paid)).toBe('1');

    // Explicit | money filter never double-divides and works on arbitrary paths & currencies.
    expect(expressionText('event.payload.amount | money', paid)).toBe('33,000.00');
    expect(expressionText('event.payload.lines.0.quantity | money: "JPY"', paid)).toBe('1');
    expect(render('{{event.payload.amount | money: "USD"}}', paid)).toBe('33,000.00');
    expect(renderText('{{event.payload.amount}}', paid)).toBe('33,000.00');
    expect(expressionText('event.payload.amount | round: 0', paid)).toBe('3300000');

    // Structured/JSON render keeps raw minor units unless | money is explicit.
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

  it('keeps URL placeholders raw inside plain copy and rich email documents', () => {
    expect(
      renderText(
        'Paid {{event.payload.amount}} MNT; https://example.com/pay?amount={{event.payload.amount}}',
        paid,
      ),
    ).toBe('Paid 33,000.00 MNT; https://example.com/pay?amount=3300000');
    expect(
      renderText(
        '<https://example.com/pay?amount={{event.payload.amount}}|Paid {{event.payload.amount}} MNT>',
        paid,
      ),
    ).toBe('<https://example.com/pay?amount=3300000|Paid 33,000.00 MNT>');
    expect(
      renderText(
        'https://example.com/pay?amount={{event.payload.amount | default: 0}} total {{event.payload.amount}}',
        paid,
      ),
    ).toBe('https://example.com/pay?amount=3300000 total 33,000.00');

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
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'Link https://example.com/pay?amount=' },
              { type: 'variable', attrs: { id: 'event.payload.amount' } },
              { type: 'text', text: ' for ' },
              { type: 'variable', attrs: { id: 'event.payload.amount' } },
            ],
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
    expect(filledDoc.content?.[2]?.content?.map((node) => node.text).join('')).toBe(
      'Link https://example.com/pay?amount=3300000 for 33,000.00',
    );
  });

  it('preserves InvoiceLine integer and MethodShare positive integer validators', () => {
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
      paidPayload?.safeParse({ ...basePaid, lines: [{ ...validLine, amount: 12.5 }] }).success,
    ).toBe(false);
    expect(
      paidPayload?.safeParse({ ...basePaid, methodSplit: [{ method: 'card', amount: 0 }] }).success,
    ).toBe(false);
  });
});
