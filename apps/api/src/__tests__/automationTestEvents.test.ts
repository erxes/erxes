import { describe, expect, it } from 'vite-plus/test';
import { action, useAutomations } from './automations.fixture';
import { emailDoc, field, paragraph } from './broadcasts.fixture';
import { useTestDatabase } from './db';
import { settle } from './settle';

describe('automation test events and email preview', { timeout: 240_000 }, () => {
  useTestDatabase();

  const t = useAutomations();

  it('lists recent trigger events, replays one by eventId, and returns rendered email HTML', async () => {
    const customer = await t
      .owner()
      .customers.create({ firstName: 'Saran', primaryEmail: 'saran@mail.mn' });

    await t.owner().payments.recordPayment({
      amount: 45_000,
      currency: 'MNT',
      description: 'Order #42',
      referenceType: 'order',
      referenceId: 'order-42',
      method: 'cash',
      taxReceipt: false,
      lines: [{ name: 'Tea', quantity: 1, unitPrice: 45_000 }],
    });
    await settle();

    const paid = await t.owner().automations.create({
      name: 'Payment receipt',
      definition: {
        trigger: {
          kind: 'event',
          event: 'core.payment.paid',
          conditions: {
            match: 'all',
            rules: [{ path: 'event.payload.referenceId', op: 'eq', value: 'order-42' }],
          },
        },
        steps: [
          action('mail', 'core.email.send', {
            to: 'buyer@mail.mn',
            subject: 'Receipt {{event.payload.referenceId}}',
            body: emailDoc(
              paragraph(
                'Paid for ',
                field('event.payload.referenceId'),
                ' in ',
                field('event.payload.currency'),
              ),
            ),
          }),
        ],
      },
    });

    const listed = await t.owner().automations.testEvents({ id: paid.id });

    expect(listed.data.length).toBeGreaterThanOrEqual(1);
    const recent = listed.data.find((event) => event.payload.referenceId === 'order-42');

    expect(recent).toBeDefined();
    expect(recent?.type).toBe('core.payment.paid');

    const dry = await t.owner().automations.test({ id: paid.id, eventId: recent?.id });

    expect(dry.triggerMatches).toBe(true);
    expect(dry.trace[0]).toMatchObject({
      stepId: 'mail',
      input: {
        subject: 'Receipt order-42',
        body: 'Paid for order-42 in MNT',
      },
    });
    expect(dry.trace[0]?.html).toContain('Paid for order-42 in MNT');

    // Editing payload while replaying an event overrides event.payload for the dry run.
    const tweaked = await t.owner().automations.test({
      id: paid.id,
      eventId: recent?.id,
      payload: { referenceId: 'order-99', currency: 'USD' },
    });

    expect(tweaked.triggerMatches).toBe(false);
    expect(tweaked.trace[0]?.input).toMatchObject({ subject: 'Receipt order-99' });

    // Customer-scoped events inherit subjectName in testEvents and default subject in dry-run.
    const welcomed = await t.owner().automations.create({
      name: 'Welcome',
      definition: {
        trigger: { kind: 'event', event: 'core.customer.created' },
        steps: [action('note', 'core.note.add', { body: 'Hi {{subject.firstName}}' })],
      },
    });

    const customerEvents = await t.owner().automations.testEvents({ id: welcomed.id });
    const createdEvent = customerEvents.data.find((event) => event.subjectId === customer.id);

    expect(createdEvent?.subjectName).toBe('Saran');

    const customerDry = await t
      .owner()
      .automations.test({ id: welcomed.id, eventId: createdEvent?.id });

    expect(customerDry.trace[0]).toMatchObject({
      stepId: 'note',
      input: { body: 'Hi Saran' },
      html: null,
    });

    // Cross-type eventId is rejected with 404, and non-event triggers refuse eventId with 400.
    await expect(
      t.owner().automations.test({ id: paid.id, eventId: createdEvent?.id }),
    ).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });

    const manual = await t.owner().automations.create({
      name: 'Manual',
      definition: {
        trigger: { kind: 'manual', audience: { type: 'customer' } },
        steps: [action('note', 'core.note.add', { body: 'Manual' })],
      },
    });

    expect((await t.owner().automations.testEvents({ id: manual.id })).data).toEqual([]);
    await expect(
      t.owner().automations.test({ id: manual.id, eventId: createdEvent?.id }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_INPUT' });
  });

  it('enforces automations.view vs automations.manage and isolates organisations', async () => {
    const previous =
      (await t.owner().roles.list({})).data.find((role) => role.key === 'member')?.permissions ??
      [];

    await t.owner().roles.update({ key: 'member', permissions: [...previous, 'automations.view'] });

    try {
      const customer = await t.owner().customers.create({ firstName: 'ViewerTarget' });
      await settle();

      const { id } = await t.owner().automations.create({
        name: 'Viewer test',
        definition: {
          trigger: { kind: 'event', event: 'core.customer.created' },
          steps: [action('note', 'core.note.add', { body: 'Hi {{subject.firstName}}' })],
        },
      });

      const listed = await t.member().automations.testEvents({ id });
      const event = listed.data.find((item) => item.subjectId === customer.id);

      expect(event).toBeDefined();

      const dry = await t.member().automations.test({ id, eventId: event?.id });

      expect(dry.trace[0]?.input).toEqual({ body: 'Hi ViewerTarget' });

      // Viewers cannot probe arbitrary event types via the draft `event` override.
      await expect(
        t.member().automations.testEvents({ id, event: 'core.payment.paid' }),
      ).rejects.toMatchObject({ status: 403, code: 'NOT_ALLOWED' });

      // Another organisation cannot list events or replay another org's automation or eventId.
      await expect(t.other().automations.testEvents({ id })).rejects.toMatchObject({
        status: 404,
        code: 'NOT_FOUND',
      });

      const otherAuto = await t.other().automations.create({
        name: 'Other org',
        definition: {
          trigger: { kind: 'event', event: 'core.customer.created' },
          steps: [action('note', 'core.note.add', { body: 'Other' })],
        },
      });

      await expect(
        t.other().automations.test({ id: otherAuto.id, eventId: event?.id }),
      ).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
    } finally {
      await t.owner().roles.update({ key: 'member', permissions: previous });
    }
  });
});
