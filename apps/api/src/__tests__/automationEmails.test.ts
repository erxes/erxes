import type { EmailNode } from '@erxes/core-db';
import { describe, expect, it } from 'vite-plus/test';
import { action, forCustomer, useAutomations } from './automations.fixture';
import { emailDoc, emailsTo, field, linkTo, paragraph, say } from './broadcasts.fixture';
import { useTestDatabase } from './db';
import { settle } from './settle';

describe('automation emails', { timeout: 240_000 }, () => {
  useTestDatabase();

  const t = useAutomations();

  const sendTo = async (
    firstName: string,
    input: Record<string, unknown>,
    customer: { lastName?: string; code?: string } = {},
  ) => {
    const id = await t.active(
      firstName,
      forCustomer(firstName, [action('mail', 'core.email.send', { to: 'subject', ...input })]),
    );

    const primaryEmail = `${firstName.toLowerCase()}@mail.mn`;

    await t.owner().customers.create({ firstName, primaryEmail, ...customer });
    await settle();

    return { id, email: emailsTo(primaryEmail)[0] };
  };

  const rejects = (body: unknown) =>
    t.owner().automations.create({
      name: 'Refused',
      definition: forCustomer('Nobody', [
        action('mail', 'core.email.send', { to: 'subject', subject: 'Hi', body }),
      ]),
    });

  it('sends a rich message as HTML and text, with the run’s values and the Cc', async () => {
    const { id, email } = await sendTo(
      'Rich',
      {
        subject: 'Hi {{subject.firstName}}',
        cc: 'boss@acme.mn',
        body: emailDoc(
          { type: 'heading', attrs: { level: 1 }, content: [field('subject.firstName')] },
          paragraph(
            'Code ',
            field('subject.code', 'on its way'),
            ', last name ',
            field('subject.lastName', 'not given'),
            ', typed {{subject.firstName | upper}}. ',
            linkTo('Open', 'https://acme.mn/{{subject.code fallback="new"}}'),
          ),
        ),
      },
      { code: 'C-7' },
    );

    expect(email).toMatchObject({ subject: 'Hi Rich', cc: ['boss@acme.mn'] });
    expect(email?.html).toMatch(/<h1[^>]*>Rich<\/h1>/);
    expect(email?.html).toContain('href="https://acme.mn/C-7"');
    expect(email?.text).toContain('Code C-7, last name not given, typed RICH.');
    expect(email?.html).not.toContain('{{');
    expect(email?.html).not.toContain('"type":');

    const logged = (await t.onlyRun(id)).steps[0]?.input;

    expect(logged).toMatchObject({ subject: 'Hi Rich' });
    expect(JSON.stringify(logged)).toContain('Code C-7, last name not given');
    expect(JSON.stringify(logged)).not.toContain('paragraph');
  });

  it('writes a value as text, never as markup, and drops a link it would make unsafe', async () => {
    const { email } = await sendTo(
      'Unsafe',
      {
        subject: 'Hi',
        body: say(field('subject.lastName'), linkTo('Open', '{{subject.code}}')),
      },
      { lastName: '<img src=x onerror=alert(1)>', code: 'javascript:alert(1)' },
    );

    expect(email?.html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(email?.html).not.toContain('<img src=x');
    expect(email?.html).not.toContain('href="javascript:');
  });

  it('sends the whole text part of a long rich message', async () => {
    const long = 'a'.repeat(15_000);

    const { email } = await sendTo('Long', {
      subject: 'Hi',
      body: emailDoc(paragraph(long), paragraph(`${long} the end`)),
    });

    expect(email?.text.length).toBeGreaterThan(30_000);
    expect(email?.text).toContain('the end');
  });

  it('still sends a plain-text message, with its Cc', async () => {
    const { email } = await sendTo('Plain', {
      subject: 'Hi',
      cc: 'boss@acme.mn',
      body: 'Hello {{subject.firstName}}',
    });

    expect(email).toMatchObject({ cc: ['boss@acme.mn'] });
    expect(email?.text).toContain('Hello Plain');
  });

  it('sends a broadcast template’s fields and fallbacks, as a step keeps them', async () => {
    const mapped = [
      ['subject.firstName', 'friend'],
      ['subject.lastName', 'no last name'],
      ['subject.fullName', 'no name'],
      ['subject.primaryEmail', 'no email'],
      ['subject.primaryPhone', 'no phone'],
      ['subject.code', 'no code'],
      ['subject.position', 'no position'],
    ].map(([id = '', fallback]) => paragraph(field(id, fallback)));

    const { id, email } = await sendTo('Mapped', { subject: 'Hi', body: emailDoc(...mapped) });

    expect((await t.onlyRun(id)).run).toMatchObject({ status: 'succeeded', error: null });
    expect(email?.text.split(/\n+/)).toEqual([
      'Mapped',
      'no last name',
      'Mapped',
      'mapped@mail.mn',
      'no phone',
      'no code',
      'no position',
    ]);
  });

  it('shows a dry run the message with the record’s values', async () => {
    const { id: subjectId } = await t
      .owner()
      .customers.create({ firstName: 'Dry', primaryEmail: 'dry@mail.mn' });

    const { id } = await t.owner().automations.create({
      name: 'Dry run',
      definition: forCustomer('Dry', [
        action('mail', 'core.email.send', {
          to: 'subject',
          subject: 'Hi',
          body: say('Hello ', field('subject.firstName')),
        }),
      ]),
    });

    const { trace } = await t.owner().automations.test({ id, subjectType: 'customer', subjectId });

    expect(trace[0]).toMatchObject({ stepId: 'mail', input: { body: 'Hello Dry' } });
    expect(emailsTo('dry@mail.mn')).toEqual([]);
  });

  it('formats minor-unit invoice amounts and line prices in rich automation emails', async () => {
    const { id } = await t.owner().automations.create({
      name: 'Paid receipt',
      definition: {
        trigger: { kind: 'event', event: 'core.payment.paid' },
        steps: [
          action('mail', 'core.email.send', {
            to: 'buyer@mail.mn',
            subject: 'Paid {{event.payload.amount}} {{event.payload.currency}}',
            body: emailDoc(
              paragraph(
                'Order total: ',
                field('event.payload.amount'),
                ' ',
                field('event.payload.currency'),
              ),
              paragraph(
                'Qty ',
                field('event.payload.lines.0.quantity'),
                ' x ',
                field('event.payload.lines.0.unitPrice'),
                ' = ',
                field('event.payload.lines.0.amount'),
              ),
              paragraph(
                linkTo('Receipt', 'https://example.com/pay?amount={{event.payload.amount}}'),
              ),
            ),
          }),
          action('hook', 'core.webhook.post', {
            url: 'https://example.com/accounting?amount={{event.payload.amount}}',
            body: {
              amount: '{{event.payload.amount}}',
              reference: 'payment-{{event.payload.amount}}',
            },
          }),
          action('plain', 'core.email.send', {
            to: 'buyer@mail.mn',
            subject: 'Receipt',
            body: 'Paid {{event.payload.amount}} MNT; https://example.com/pay?amount={{event.payload.amount}}',
          }),
          action('slack', 'slack.send_message', {
            channelId: 'C0123456789',
            text: '<https://example.com/pay?amount={{event.payload.amount}}|Paid {{event.payload.amount}} MNT>',
          }),
          action('file', 'github.create_file', {
            owner: 'acme',
            repository: 'ledger',
            path: 'pay.json',
            message: 'Record payment',
            content: '{"amount": {{event.payload.amount}}}',
          }),
          action('album', 'telegram.send_album', {
            chatId: '12345',
            parseMode: 'MarkdownV2',
            caption: '*Paid* {{event.payload.amount}} MNT',
            files:
              'https://example.com/a.jpg?amount={{event.payload.amount}}\nhttps://example.com/b.jpg?amount={{event.payload.amount}}',
          }),
          action('tgMd', 'telegram.send_message', {
            chatId: '12345',
            parseMode: 'MarkdownV2',
            text: '*Paid* {{event.payload.amount}} MNT',
          }),
          action('tgEdit', 'telegram.edit_message', {
            chatId: '12345',
            messageId: 1,
            parseMode: 'MarkdownV2',
            text: '*Updated* {{event.payload.amount}} MNT',
          }),
        ],
      },
    });

    const { trace } = await t.owner().automations.test({
      id,
      payload: {
        invoiceId: 'inv_1',
        amount: 3_300_000,
        paidAmount: 3_300_000,
        currency: 'MNT',
        lines: [{ name: 'Tea', quantity: 1, unitPrice: 3_300_000, amount: 3_300_000 }],
      },
    });

    expect(trace[0]).toMatchObject({
      stepId: 'mail',
      input: {
        subject: 'Paid 33,000.00 MNT',
        body: 'Order total: 33,000.00 MNT\n\nQty 1 x 33,000.00 = 33,000.00\n\nReceipt https://example.com/pay?amount=3300000',
      },
    });
    expect(trace[1]).toMatchObject({
      stepId: 'hook',
      input: {
        url: 'https://example.com/accounting?amount=3300000',
        body: { amount: 3_300_000, reference: 'payment-3300000' },
      },
    });
    expect(trace[2]).toMatchObject({
      stepId: 'plain',
      input: {
        body: 'Paid 33,000.00 MNT; https://example.com/pay?amount=3300000',
      },
    });
    expect(trace[3]).toMatchObject({
      stepId: 'slack',
      input: {
        text: '<https://example.com/pay?amount=3300000|Paid 33,000.00 MNT>',
      },
    });
    expect(trace[4]).toMatchObject({
      stepId: 'file',
      input: {
        content: '{"amount": 3300000}',
      },
    });
    expect(trace[5]).toMatchObject({
      stepId: 'album',
      input: {
        caption: '*Paid* 33,000\\.00 MNT',
        files: 'https://example.com/a.jpg?amount=3300000\nhttps://example.com/b.jpg?amount=3300000',
      },
    });
    expect(trace[6]).toMatchObject({
      stepId: 'tgMd',
      input: { text: '*Paid* 33,000\\.00 MNT' },
    });
    expect(trace[7]).toMatchObject({
      stepId: 'tgEdit',
      input: { text: '*Updated* 33,000\\.00 MNT' },
    });
  });

  it('refuses raw HTML and a value with an unknown filter when the automation is turned on', async () => {
    const refused: (EmailNode | string)[] = [
      emailDoc({ type: 'htmlCodeBlock', content: [{ type: 'text', text: '<script>' }] }),
      say(field('subject.firstName | friend')),
      say(linkTo('Open', 'javascript:alert(1)')),
      say(),
      'x'.repeat(20_001),
    ];

    for (const body of refused) {
      const { id } = await rejects(body);

      await expect(t.owner().automations.activate({ id })).rejects.toMatchObject({
        status: 400,
        code: 'INVALID_AUTOMATION',
      });
    }
  });
});
