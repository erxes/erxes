import { CORE_EVENT_TYPES, payloadFields } from '@erxes/core-contract';
import { describe, expect, it } from 'vite-plus/test';
import { eventDataFields } from '../builder/flowChecks';
import {
  amountText,
  blankItem,
  describeTestEvent,
  rowFields,
  setAt,
  splitFields,
  type TestField,
  testFields,
  usedPaths,
} from '../testData';

/** What the builder knows of a core event, as the catalog sends it. */
const declaredBy = (type: string) => {
  const event = CORE_EVENT_TYPES.find((item) => item.type === type);

  return eventDataFields({
    type,
    label: event?.label ?? type,
    source: 'core',
    fields: event && 'payload' in event ? payloadFields(event.payload) : [],
  });
};

const PAID = {
  lines: [
    {
      name: 'Green tea',
      amount: 3_300_000,
      plugin: null,
      quantity: 1,
      productId: null,
      unitPrice: 3_300_000,
    },
  ],
  amount: 3_300_000,
  method: 'transfer',
  source: 'core',
  currency: 'MNT',
  metadata: { roomNumber: '42' },
  invoiceId: 'inv_1',
  methodSplit: null,
  pointsAmount: null,
  referenceId: null,
  settledFrom: null,
};

const idsOf = (fields: TestField[]) => fields.map((field) => field.id);

const find = (fields: TestField[], id: string) => {
  const field = fields.find((item) => item.id === id);

  if (!field) throw new Error(`no field ${id}`);

  return field;
};

const kindsOf = (type: string, payload = {}) =>
  Object.fromEntries(testFields(payload, declaredBy(type)).map(({ id, kind }) => [id, kind]));

describe('automation test data', () => {
  const declared = declaredBy('core.payment.paid');

  it('leads with what the event holds, sets empty values aside and leaves codes to JSON', () => {
    const { main, more } = splitFields(testFields(PAID, declared), { event: PAID, used: [] });

    expect(idsOf(main)).toEqual([
      'amount',
      'currency',
      'method',
      'source',
      'lines',
      'metadata.roomNumber',
    ]);
    expect(idsOf(more)).toEqual([
      'methodSplit',
      'pointsAmount',
      'paidAmount',
      'gateway',
      'settledFrom',
    ]);
    expect(find(main, 'metadata.roomNumber').label).toBe('Metadata › Room number');
  });

  it('opens an example on what the automation reads, else on its first few values', () => {
    const fields = testFields({ amount: 100, currency: 'MNT', gateway: null }, declared);
    const mainOf = (used: string[]) => idsOf(splitFields(fields, { event: undefined, used }).main);

    expect(mainOf(['gateway', 'amount'])).toEqual(['amount', 'gateway']);
    expect(mainOf([])).toHaveLength(8);
    expect(mainOf([])).toContain('methodSplit');
    expect(mainOf([])).not.toContain('invoiceId');
  });

  it('shows an id the automation reads, and keeps a value in place while it is edited', () => {
    const used = usedPaths({
      conditions: [{ path: 'event.payload.referenceId' }],
      text: '{{event.payload.lines.*.name}}',
    });

    expect(used).toEqual(['referenceId', 'lines.*.name']);

    const edited = setAt(setAt(PAID, ['method'], ''), ['settledFrom'], 'pending');
    const { main, more } = splitFields(testFields(edited, declared), { event: PAID, used });

    expect(idsOf(main)).toEqual(expect.arrayContaining(['referenceId', 'method']));
    expect(idsOf(more)).toContain('settledFrom');
  });

  it('picks what has known values instead of typing it', () => {
    expect(kindsOf('core.payment.paid', PAID)).toMatchObject({
      method: 'choice',
      settledFrom: 'choice',
      source: 'record',
      gateway: 'record',
    });
    expect(kindsOf('core.product.created')).toMatchObject({
      name: 'text',
      kind: 'choice',
      status: 'choice',
      categoryId: 'record',
    });
    expect(kindsOf('core.stock.changed')).toMatchObject({
      productIds: 'record',
      branchId: 'record',
      departmentId: 'record',
    });
    expect(find(testFields(PAID, declared), 'method').known?.options).toContain('transfer');

    const share = rowFields(
      { ...PAID, methodSplit: [{ method: 'cash', amount: 100 }] },
      find(testFields(PAID, declared), 'methodSplit'),
      0,
    );

    expect(share.map(({ kind }) => kind)).toEqual(['choice', 'money']);
  });

  it('shows a lead stage as one value, whole or missing', () => {
    const stage = { id: 's1', name: 'New', kind: 'open', color: '#fff' };
    const payload = { event: 'stage', from: null, to: stage, reason: null };
    const fields = testFields(payload, declaredBy('core.lead.stage_changed'));

    expect(fields.map(({ id, label, kind }) => [id, label, kind])).toEqual([
      ['event', 'Change', 'choice'],
      ['from', 'From stage', 'record'],
      ['to', 'To stage', 'record'],
      ['reason', 'Reason', 'text'],
    ]);
    expect(idsOf(splitFields(fields, { event: undefined, used: ['to.name'] }).main)).toEqual([
      'to',
    ]);
  });

  it('knows amounts and their currency, also inside rows and for a fixed currency', () => {
    const fields = testFields(PAID, declared);
    const lines = find(fields, 'lines');

    expect(find(fields, 'amount')).toMatchObject({ kind: 'money', currency: 'MNT' });
    expect(find(fields, 'currency').kind).toBe('currency');
    expect(
      rowFields(PAID, lines, 0).map(({ label, kind, currency }) => [label, kind, currency]),
    ).toEqual([
      ['Product', 'text', undefined],
      ['Quantity', 'number', undefined],
      ['Unit price', 'money', 'MNT'],
      ['Amount', 'money', 'MNT'],
    ]);
    expect(
      find(
        testFields({ totalAmount: 100 }, declaredBy('core.ebarimt.receipt_issued')),
        'totalAmount',
      ),
    ).toMatchObject({ kind: 'money', currency: 'MNT' });
    expect(amountText(3_300_000, 'MNT')).toBe('33,000.00 MNT');
    expect(amountText(500, 'JPY')).toBe('500 JPY');
  });

  it('edits a value inside a row without touching the rest, and adds an empty row', () => {
    const next = setAt(PAID, ['lines', '0', 'quantity'], 3);

    expect(next).toEqual({ ...PAID, lines: [{ ...PAID.lines[0], quantity: 3 }] });
    expect(PAID.lines[0]?.quantity).toBe(1);
    expect(blankItem(find(testFields(PAID, declared), 'lines'))).toEqual({
      name: '',
      amount: 0,
      plugin: null,
      quantity: 0,
      productId: null,
      unitPrice: 0,
    });
  });

  it('grows a list to the row a condition names, within reason', () => {
    expect(setAt({ lines: [{ a: 1 }] }, ['lines', '2', 'a'], 3)).toEqual({
      lines: [{ a: 1 }, null, { a: 3 }],
    });
    expect(setAt({ lines: [] }, ['lines', '900000000', 'a'], 3)).toEqual({ lines: [] });

    const long = { lines: Array.from({ length: 1001 }, () => 1) };

    expect(setAt(long, ['lines', '1000'], 2).lines).toEqual([...long.lines.slice(1), 2]);
    expect(setAt(long, ['lines', '1001'], 2)).toEqual(long);
  });

  it('adds a row with its dotted columns nested, as the form reads them', () => {
    const declaredRows = eventDataFields({
      type: 'shop.order.paid',
      label: 'Order paid',
      source: 'shop',
      fields: [
        {
          key: 'lines',
          label: 'Lines',
          type: 'list',
          items: [{ key: 'detail.quantity', label: 'Quantity', type: 'number' }],
        },
      ],
    });

    const rows = find(testFields({ lines: [{ detail: { quantity: 2 } }] }, declaredRows), 'lines');

    expect(blankItem(rows)).toEqual({ detail: { quantity: 0 } });
  });

  it('keeps what only looks like a date as text', () => {
    expect(testFields({ when: '2026-12-31' }, [])[0]?.kind).toBe('date');
    expect(testFields({ when: '2026-13-45T99:99' }, [])[0]?.kind).toBe('text');
  });

  it('reads a webhook request nothing declares by what it holds', () => {
    const request = {
      method: 'POST',
      body: {
        customer: { email: 'a@b.mn', id: 7 },
        paid: true,
        at: '2026-01-15T10:00:00Z',
        items: [{ sku: 'T-1', qty: 2 }],
        tags: ['vip'],
        note: null,
      },
      query: { source: 'shop' },
    };

    const body = testFields(request, [], ['body']);

    expect(body.map(({ id, label, kind }) => [id, label, kind])).toEqual([
      ['body.customer.email', 'Customer › Email', 'text'],
      ['body.customer.id', 'Customer › Id', 'number'],
      ['body.paid', 'Paid', 'boolean'],
      ['body.at', 'At', 'date'],
      ['body.items', 'Items', 'list'],
      ['body.tags', 'Tags', 'list'],
    ]);
    expect(idsOf(splitFields(body, { event: undefined, used: [] }).more)).toEqual([
      'body.customer.id',
    ]);
    expect(rowFields(request, find(body, 'body.items'), 0).map(({ label }) => label)).toEqual([
      'Sku',
      'Qty',
    ]);
    expect(blankItem(find(body, 'body.items'))).toEqual({ sku: '', qty: 0 });
    expect(blankItem(find(body, 'body.tags'))).toBe('');
    expect(testFields({ body: ['a'] }, [], ['body'])).toMatchObject([
      { id: 'body', label: 'Body', kind: 'list' },
    ]);
  });

  it('names a recent event by its summary, its person, then what its payload holds', () => {
    const naming = { fallback: 'Invoice paid', labelOf: (label: string) => label };
    const event = { summary: 'Paid #42', subjectName: 'Ada', payload: PAID };

    const nameOf = (changes: Partial<Parameters<typeof describeTestEvent>[0]>, fields = declared) =>
      describeTestEvent({ ...event, ...changes }, fields, naming);

    expect(nameOf({})).toBe('Paid #42');
    expect(nameOf({ summary: null })).toBe('Ada');

    const unnamed = { summary: null, subjectName: null };

    expect(nameOf(unnamed)).toBe('Green tea · 33,000.00 MNT');
    expect(nameOf({ ...unnamed, payload: { ...PAID, lines: [] } })).toBe('33,000.00 MNT');
    expect(nameOf({ ...unnamed, payload: { plan: 'pro', seats: 3 } }, [])).toBe(
      'Plan: pro · Seats: 3',
    );
    expect(nameOf({ ...unnamed, payload: { orderId: 'x' } }, [])).toBe('Invoice paid');
  });
});
