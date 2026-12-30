import type { EmailNode } from '@erxes/core-db';
import { describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { action, useAutomations } from './automations.fixture';
import { emailDoc, field, linkTo, paragraph } from './broadcasts.fixture';
import { useTestDatabase } from './db';

const cell = (...parts: (string | EmailNode)[]): EmailNode => ({
  type: 'tableCell',
  attrs: {},
  content: [paragraph(...parts)],
});

const row = (...cells: EmailNode[]): EmailNode => ({ type: 'tableRow', attrs: {}, content: cells });

const table = (...rows: EmailNode[]): EmailNode => ({ type: 'table', attrs: {}, content: rows });

/** A field of each of the paid order's lines. */
const line = (key: string) => field(`event.payload.lines.*.${key}`);

const Sent = z.object({ html: z.string(), input: z.object({ body: z.string() }) });

describe('tables in automation emails', { timeout: 240_000 }, () => {
  useTestDatabase();

  const t = useAutomations();

  it('repeats a table row for every item of a list', async () => {
    const { id } = await t.owner().automations.create({
      name: 'Order lines',
      definition: {
        trigger: { kind: 'event', event: 'core.payment.paid' },
        steps: [
          action('mail', 'core.email.send', {
            to: 'buyer@mail.mn',
            subject: 'Order',
            body: emailDoc(
              table(
                row(cell('Product'), cell('Price'), cell('Link')),
                row(
                  cell(line('name'), ' x{{event.payload.lines.*.quantity}}'),
                  cell(line('unitPrice')),
                  cell(linkTo('Open', 'https://acme.mn/{{event.payload.lines.*.productId}}')),
                ),
              ),
              // A layout table: its own row is written once.
              table(
                row(cell('Layout'), {
                  type: 'tableCell',
                  attrs: {},
                  content: [table(row(cell(line('name'))))],
                }),
              ),
              paragraph('Total ', field('event.payload.amount')),
            ),
          }),
        ],
      },
    });

    const bodyFor = async (names: string[]) => {
      const { trace } = await t.owner().automations.test({
        id,
        payload: {
          amount: 3_300_000 * names.length,
          currency: 'MNT',
          lines: names.map((name, index) => ({
            productId: `p${index}`,
            name,
            quantity: index + 1,
            unitPrice: 3_300_000,
          })),
        },
      });

      return Sent.parse(trace[0]);
    };

    const names = Array.from({ length: 15 }, (_, index) => `Item-${index}.`);
    const { html, input } = await bodyFor(names);
    const many = input.body;

    names.forEach((name, index) => {
      expect(many).toContain(`${name} x${index + 1}`);
      expect(many).toContain(`https://acme.mn/p${index}`);
      // Once in the table, once in the one inside the layout.
      expect(many.split(name)).toHaveLength(3);
      expect(html.split(name)).toHaveLength(3);
    });
    expect(many.split('33,000.00')).toHaveLength(16);
    expect(many.split('Layout')).toHaveLength(2);
    expect(many).toContain('Total 495,000.00');

    const none = (await bodyFor([])).input.body;

    expect(none).toContain('Product');
    expect(none).toContain('Total 0.00');
    expect(none).not.toContain('Open');
  });
});
