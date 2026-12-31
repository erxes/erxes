import type { AutomationTrigger, DataField } from '@erxes/core-contract';
import { describe, expect, it } from 'vite-plus/test';
import {
  parseJsonObject,
  synthesizeTriggerPayload,
  synthesizeWebhookPayload,
  triggerIdentity,
} from '../testSample';

const WORDS = { currency: 'MNT', labelOf: (label: string) => label };

describe('automation test sample helpers', () => {
  it('parses JSON objects and rejects arrays, primitives, and invalid JSON', () => {
    expect(parseJsonObject('{"amount": 3300000}')).toEqual({
      ok: true,
      value: { amount: 3_300_000 },
    });
    expect(parseJsonObject('[1, 2, 3]').ok).toBe(false);
    expect(parseJsonObject('"hello"').ok).toBe(false);
    expect(parseJsonObject('{broken').ok).toBe(false);
  });

  it('synthesizes event payloads from catalog fields and Only if conditions', () => {
    const fields: DataField[] = [
      { key: 'amount', label: 'Amount', type: 'number' },
      { key: 'currency', label: 'Currency', type: 'text' },
      { key: 'paid', label: 'Paid', type: 'boolean' },
      { key: 'metadata.roomNumber', label: 'Room', type: 'text' },
      { key: 'tags', label: 'Tags', type: 'tags' },
    ];

    const trigger: AutomationTrigger = {
      kind: 'event',
      event: 'core.payment.paid',
      conditions: {
        match: 'all',
        rules: [
          { path: 'event.payload.amount', op: 'gt', value: 50_000 },
          { path: 'event.payload.currency', op: 'eq', value: 'MNT' },
          { path: 'event.payload.method', op: 'in', value: ['card', 'cash'] },
          { path: 'event.payload.metadata.roomNumber', op: 'eq', value: '42' },
          { path: 'event.payload.metadata.floor', op: 'eq', value: 2 },
          { path: 'event.payload.__proto__.polluted', op: 'eq', value: true },
        ],
      },
    };

    const sample = synthesizeTriggerPayload(trigger, fields, WORDS);

    expect(sample).toEqual({
      amount: 50_001,
      currency: 'MNT',
      paid: true,
      metadata: { roomNumber: '42', floor: 2 },
      tags: [],
      method: 'card',
    });
    expect('polluted' in Object.prototype).toBe(false);
  });

  it('synthesizes webhook requests from subject lookup and condition rules', () => {
    const trigger: Extract<AutomationTrigger, { kind: 'webhook' }> = {
      kind: 'webhook',
      subject: {
        type: 'customer',
        by: 'primaryEmail',
        field: 'body.customer.email',
      },
      conditions: {
        match: 'all',
        rules: [
          { path: 'event.payload.body.plan', op: 'eq', value: 'pro' },
          { path: 'event.payload.query.source', op: 'eq', value: 'checkout' },
        ],
      },
    };

    expect(synthesizeWebhookPayload(trigger)).toEqual({
      method: 'POST',
      body: {
        customer: { email: 'sample@example.com' },
        plan: 'pro',
      },
      query: {
        source: 'checkout',
      },
    });
  });

  it('fills example amounts, currency and rows, and leaves records to be picked', () => {
    const currencyField = { currencyField: 'currency' };

    const sample = synthesizeTriggerPayload(
      { kind: 'event', event: 'core.payment.paid' },
      [
        { key: 'amount', label: 'Amount', type: 'number', money: currencyField },
        { key: 'currency', label: 'Currency', type: 'text' },
        { key: 'ownerId', label: 'Owner', type: 'member' },
        { key: 'method', label: 'Method', type: 'text', options: ['cash', 'card'] },
        { key: 'to.id', label: 'To stage id', type: 'text', pickFrom: 'lead_stage' },
        { key: 'to.name', label: 'To stage', type: 'text' },
        {
          key: 'lines',
          label: 'Lines',
          type: 'list',
          items: [
            { key: 'name', label: 'Product', type: 'text' },
            { key: 'amount', label: 'Amount', type: 'number', money: currencyField },
          ],
        },
      ],
      WORDS,
    );

    expect(sample).toEqual({
      amount: 1_000_000,
      currency: 'MNT',
      ownerId: null,
      method: 'cash',
      to: null,
      lines: [{ name: 'Product', amount: 1_000_000 }],
    });
  });

  it('finds the currency of amounts only rows hold', () => {
    const sample = synthesizeTriggerPayload(
      { kind: 'event', event: 'sales.order.paid' },
      [
        { key: 'currency', label: 'Currency', type: 'text' },
        {
          key: 'lines',
          label: 'Lines',
          type: 'list',
          items: [
            {
              key: 'amount',
              label: 'Amount',
              type: 'number',
              money: { currencyField: 'currency' },
            },
          ],
        },
      ],
      WORDS,
    );

    expect(sample).toEqual({ currency: 'MNT', lines: [{ amount: 1_000_000 }] });
  });

  it('keeps lists as lists, and nests the dotted columns of their rows', () => {
    const sample = synthesizeTriggerPayload(
      {
        kind: 'event',
        event: 'core.stock.changed',
        conditions: {
          match: 'all',
          rules: [
            { path: 'event.payload.productIds', op: 'contains', value: 'p1' },
            { path: 'event.payload.productIds', op: 'contains', value: 'p2' },
            { path: 'event.payload.branchIds', op: 'eq', value: ['b1'] },
          ],
        },
      },
      [
        { key: 'productIds', label: 'Products', type: 'list', pickFrom: 'product' },
        { key: 'branchIds', label: 'Branches', type: 'list', pickFrom: 'branch' },
        {
          key: 'lines',
          label: 'Lines',
          type: 'list',
          items: [{ key: 'detail.quantity', label: 'Quantity', type: 'number' }],
        },
      ],
      WORDS,
    );

    expect(sample).toEqual({
      productIds: ['p1', 'p2'],
      branchIds: ['b1'],
      lines: [{ detail: { quantity: 1 } }],
    });
  });

  it('builds stable trigger identities independent of app param key order', () => {
    expect(
      triggerIdentity({
        kind: 'app',
        app: 'github',
        trigger: 'issue_opened',
        connectionId: 'conn_1',
        params: { repo: 'erxes/erxes', labels: ['bug'] },
      }),
    ).toBe(
      triggerIdentity({
        kind: 'app',
        app: 'github',
        trigger: 'issue_opened',
        connectionId: 'conn_1',
        params: { labels: ['bug'], repo: 'erxes/erxes' },
      }),
    );

    expect(
      triggerIdentity({
        kind: 'app',
        app: 'stripe',
        trigger: 'payment_succeeded',
        connectionId: 'conn_1',
        params: {},
      }),
    ).not.toBe(
      triggerIdentity({
        kind: 'app',
        app: 'stripe',
        trigger: 'payment_succeeded',
        connectionId: 'conn_2',
        params: {},
      }),
    );
  });
});
