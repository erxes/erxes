import type { AutomationTrigger, DataField } from '@erxes/core-contract';
import { describe, expect, it } from 'vite-plus/test';
import {
  describeTestEvent,
  parseJsonObject,
  synthesizeTriggerPayload,
  synthesizeWebhookPayload,
  triggerIdentity,
} from '../testSample';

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

    const sample = synthesizeTriggerPayload(trigger, fields);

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

  it('describes recent events preferring summary, then subjectName, then short id', () => {
    const when = '2026-01-15T00:00:00.000Z';

    expect(
      describeTestEvent(
        { id: 'evt_123456789', summary: 'Paid #42', subjectName: 'Ada', occurredAt: when },
        () => '2m ago',
      ),
    ).toBe('Paid #42 · 2m ago');
    expect(
      describeTestEvent({
        id: 'evt_123456789',
        summary: null,
        subjectName: 'Ada',
        occurredAt: when,
      }),
    ).toBe('Ada');
    expect(
      describeTestEvent({
        id: 'evt_123456789',
        summary: null,
        subjectName: null,
        occurredAt: when,
      }),
    ).toBe('evt_1234');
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
