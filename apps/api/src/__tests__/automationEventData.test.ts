import { describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { settle } from './settle';
import { useTwoOrgs } from './support';

/** A payload of `count` answers, keyed `q<number>` from `from` on. */
const answers = (from: number, count: number) =>
  Object.fromEntries(
    Array.from({ length: count }, (_, at) => [`q${String(from + at).padStart(3, '0')}`, 'yes']),
  );

/** A trigger's data that core remembers from the events themselves. */
describe('automation data learned from events', () => {
  useTestDatabase();

  const t = useTwoOrgs();

  const triggerOf = async (client: ReturnType<typeof t.owner>, type: string) => {
    const { triggers } = await client.automations.catalog({});

    return triggers.find((item) => item.type === type);
  };

  it('offers what a plugin event carried here, though the plugin lists nothing', async () => {
    await t.client(await t.pluginToken()).plugins.registerManifest({
      title: 'XY',
      version: '3.0.0',
      scopes: ['events:write'],
      events: [
        { type: 'xy.chat.received', label: 'Chat received' },
        { type: 'xy.office.opened', label: 'Office opened' },
        {
          type: 'xy.leave.approved',
          label: 'Leave approved',
          fields: [{ key: 'leaveId', label: 'Leave', type: 'text', recordType: 'leave' }],
        },
      ],
    });

    expect(await triggerOf(t.owner(), 'xy.chat.received')).toMatchObject({
      fields: [],
      seen: false,
    });

    await t.xy().events.publish({
      events: [
        {
          type: 'xy.chat.received',
          payload: {
            content: 'Hi',
            unread: 2,
            urgent: false,
            labels: ['new'],
            sender: { id: 'u1' },
            replyTo: null,
            'not|a key': 'x',
          },
        },
        { type: 'xy.office.opened' },
        { type: 'xy.leave.approved', payload: { leaveId: 'l1', days: 3 } },
      ],
    });
    await settle();

    expect(await triggerOf(t.owner(), 'xy.chat.received')).toMatchObject({
      seen: true,
      fields: [
        { key: 'content', label: 'Content', type: 'text' },
        { key: 'labels', label: 'Labels', type: 'list' },
        { key: 'sender.id', label: 'Sender id', type: 'text' },
        { key: 'unread', label: 'Unread', type: 'number' },
        { key: 'urgent', label: 'Urgent', type: 'boolean' },
      ],
    });
    // Happened, and carried nothing a step can use.
    expect(await triggerOf(t.owner(), 'xy.office.opened')).toMatchObject({
      seen: true,
      fields: [],
    });
    // What the plugin lists keeps its label and record type; what it leaves out is added.
    expect((await triggerOf(t.owner(), 'xy.leave.approved'))?.fields).toEqual([
      { key: 'leaveId', label: 'Leave', type: 'text', recordType: 'leave' },
      { key: 'days', label: 'Days', type: 'number' },
    ]);
    // Another organisation learns only from its own events.
    expect(await triggerOf(t.other(), 'xy.chat.received')).toMatchObject({
      fields: [],
      seen: false,
    });

    await t.xy().events.publish({
      events: [{ type: 'xy.chat.received', payload: { content: 'Again', conversationId: 'c1' } }],
    });
    await settle();
    await t.xy().events.publish({
      events: [{ type: 'xy.chat.received', payload: { content: 'More', reply_to_id: 'm1' } }],
    });
    await settle();

    expect(
      (await triggerOf(t.owner(), 'xy.chat.received'))?.fields.map((field) => field.label),
    ).toEqual([
      'Content',
      'Labels',
      'Sender id',
      'Unread',
      'Urgent',
      'Conversation id',
      'Reply to id',
    ]);
  });

  it('stops at fifty keys for one event, however many its payloads bring', async () => {
    await t.client(await t.pluginToken()).plugins.registerManifest({
      title: 'XY',
      version: '3.1.0',
      scopes: ['events:write'],
      events: [{ type: 'xy.survey.answered', label: 'Survey answered' }],
    });

    await t.xy().events.publish({
      events: [{ type: 'xy.survey.answered', payload: answers(1, 40) }],
    });
    await settle();
    await t.xy().events.publish({
      events: [{ type: 'xy.survey.answered', payload: answers(41, 40) }],
    });
    await settle();
    await t.xy().events.publish({
      events: [{ type: 'xy.survey.answered', payload: answers(200, 5) }],
    });
    await settle();

    const keys = (await triggerOf(t.owner(), 'xy.survey.answered'))?.fields.map(
      (field) => field.key,
    );

    expect(keys).toHaveLength(50);
    expect(keys?.at(0)).toBe('q001');
    expect(keys?.at(-1)).toBe('q050');
  });

  it('offers all a paid invoice carries, and its caller’s own data once one is paid', async () => {
    const keysOf = async () =>
      (await triggerOf(t.owner(), 'core.payment.paid'))?.fields.map((field) => field.key);

    expect(await keysOf()).toEqual([
      'invoiceId',
      'amount',
      'currency',
      'method',
      'source',
      'referenceType',
      'referenceId',
      'lines',
      'paidAmount',
      'gateway',
    ]);

    await t.owner().payments.recordPayment({
      amount: 25_000,
      currency: 'MNT',
      description: 'Desk 204',
      referenceType: 'order',
      referenceId: 'desk-204',
      method: 'cash',
      taxReceipt: false,
      metadata: { deskNumber: '204', visitor: { name: 'Bat' }, 'Starts on': '2026-11-24' },
      lines: [{ name: 'Desk day', quantity: 1, unitPrice: 25_000 }],
    });
    await settle();

    expect((await triggerOf(t.owner(), 'core.payment.paid'))?.fields).toEqual(
      expect.arrayContaining([
        { key: 'lines', label: 'Lines', type: 'list' },
        { key: 'metadata.deskNumber', label: 'Metadata desk number', type: 'text' },
        { key: 'metadata.visitor.name', label: 'Metadata visitor name', type: 'text' },
        { key: 'metadata.Starts on', label: 'Metadata starts on', type: 'text' },
      ]),
    );
  });

  it('offers the product a product event is about', async () => {
    expect((await triggerOf(t.owner(), 'core.product.created'))?.fields).toEqual(
      expect.arrayContaining([
        { key: 'name', label: 'Name', type: 'text' },
        { key: 'price', label: 'Price', type: 'number' },
        { key: 'changed', label: 'Changed fields', type: 'list' },
      ]),
    );
  });
});
