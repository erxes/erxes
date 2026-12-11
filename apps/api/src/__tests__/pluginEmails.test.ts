import { load } from 'cheerio';
import { describe, expect, it } from 'vite-plus/test';
import { loggedEmails } from '~/modules/email/email';
import { useTestDatabase } from './db';
import { settle } from './settle';
import { startSmtp } from './smtp.fixture';
import { useTwoOrgs } from './support';

const readMail = (data: string) => {
  const decoded = data
    .replaceAll('=\n', '')
    .replaceAll(/=([0-9A-F]{2})/g, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    );

  const htmlAt = decoded.indexOf('<!doctype html>');
  const $ = load(decoded.slice(htmlAt));

  return {
    text: decoded.slice(0, htmlAt),
    paragraphs: $('p')
      .toArray()
      .map((paragraph) => $(paragraph).html()),
  };
};

describe('emails for plugins', () => {
  useTestDatabase();

  const t = useTwoOrgs();

  it('queues a plain message to each address once, with a reply-to, and audits it', async () => {
    await t.owner().emails.addReplyTo({ email: 'support@acme.mn' });

    const answer = await t.hr().emails.send({
      to: ['Bold@Mail.mn', 'bold@mail.mn', 'saraa@mail.mn'],
      subject: 'Your ticket #42',
      body: 'We fixed it.\n\nReply to this email if it happens again.',
      replyTo: 'support@acme.mn',
      button: { label: 'Open the ticket', link: 'https://acme.mn/tickets/42' },
    });

    expect(answer).toEqual({ queued: 2 });
    await settle();

    const sent = loggedEmails.filter((email) => email.subject === 'Your ticket #42');

    expect(sent.map((email) => email.to).toSorted((a, b) => a.localeCompare(b))).toEqual([
      'bold@mail.mn',
      'saraa@mail.mn',
    ]);
    expect(sent[0]).toMatchObject({ replyTo: 'support@acme.mn' });
    expect(sent[0]?.text).toContain('Open the ticket: https://acme.mn/tickets/42');

    const audit = await t.owner().audit.list({ action: 'email.sent' });

    expect(audit.data[0]).toMatchObject({
      actorType: 'plugin',
      actorId: 'hr',
      targetLabel: 'Your ticket #42',
    });
  });

  it.each([
    ['LF', '\n'],
    ['CRLF', '\r\n'],
  ])('keeps the body’s %s line breaks and paragraphs, with its HTML escaped', async (name, eol) => {
    const smtp = await startSmtp();

    const connection = await t.owner().integrations.connect({
      key: 'smtp',
      name,
      keys: { host: '127.0.0.1', port: String(smtp.port), secure: false, fromEmail: 'a@acme.mn' },
    });

    await t.hr().emails.send({
      to: ['lines@mail.mn'],
      subject: 'Your order',
      body: ['Order 42', 'Ships today', 'Arrives <Friday>', '', 'Thank you'].join(eol),
      connectionId: connection.id,
    });
    await settle();
    smtp.server.close();

    expect(smtp.received).toHaveLength(1);

    const mail = readMail(smtp.received[0]?.data ?? '');

    expect(mail.paragraphs).toEqual([
      'Order 42<br>Ships today<br>Arrives &lt;Friday&gt;',
      'Thank you',
    ]);
    expect(mail.text).toContain('Order 42\nShips today\nArrives <Friday>\nThank you');
  });

  it('is for plugins with emails:write only', async () => {
    const message = { to: ['x@mail.mn'], subject: 'Hi', body: 'Hello' };

    await expect(t.owner().emails.send(message)).rejects.toMatchObject({ code: 'PLUGIN_ONLY' });
    // Buttons link to https only.
    await expect(
      t.hr().emails.send({ ...message, button: { label: 'Go', link: 'http://acme.mn' } }),
    ).rejects.toMatchObject({ status: 400 });
    // Replies only to a verified address of the organisation's.
    await expect(
      t.hr().emails.send({ ...message, replyTo: 'someone@else.mn' }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_INPUT' });

    const service = t.client(await t.pluginToken());

    await service.plugins.registerManifest({
      title: 'HR',
      version: '1',
      scopes: ['customers:read'],
    });
    await expect(t.hr().emails.send(message)).rejects.toMatchObject({ code: 'SCOPE_REQUIRED' });
  });
});
