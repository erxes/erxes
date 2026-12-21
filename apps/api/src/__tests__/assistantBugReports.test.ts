import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { config } from '~/config';
import { chat, resultsOf, userMessage } from './assistantChat';
import { useTestDatabase } from './db';
import {
  type ChatRequest,
  connectProvider,
  fakeModel,
  inSteps,
  lastToolResult,
  type Script,
  systemOf,
} from './fakeModel';
import { settle } from './settle';
import { useTwoOrgs } from './support';
import { teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-tests-0121';

const PATH = '/plugins/frontline/api/public/office-key/forms/bugs';

const FIELDS = { area: 'fArea', actual: 'fActual', expected: 'fExpected', steps: 'fSteps' };

const Submission = z.strictObject({ answers: z.record(z.string(), z.string()) });

const ACCEPTED = { status: 201, body: '{"submissionId":"sub-1","customerId":null}' };

const toolNames = (request: ChatRequest | undefined) =>
  (request?.tools ?? []).map((tool) => tool.function.name);

const report = (area: string, extra: Record<string, unknown> = {}) => ({
  area,
  actual: 'The export answers INTERNAL_SERVER_ERROR with status 500',
  ...extra,
});

const reportThen =
  (input: Record<string, unknown>): Script =>
  (request) =>
    lastToolResult(request) === null ? { tool: 'reportBug', input } : { text: 'Done.' };

describe('the personal assistant reports bugs in erxes', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const received: { path: string | undefined; type: string | undefined; body: unknown }[] = [];
  let answer = ACCEPTED;
  let form: Server;
  let model: Awaited<ReturnType<typeof fakeModel>>;
  let setUp: NonNullable<typeof config.bugReport>;

  const ask = (text: string, api = t.owner()) =>
    chat(api, { message: userMessage(text), model: 'kimi-k3' });

  const answersOf = (index: number) => Submission.parse(received[index]?.body).answers;

  beforeAll(async () => {
    form = createServer((req, res) => {
      let raw = '';

      req.on('data', (data: Buffer) => (raw += data.toString()));
      req.on('end', () => {
        received.push({
          path: `${req.method} ${req.url}`,
          type: req.headers['content-type'],
          body: JSON.parse(raw),
        });
        res.writeHead(answer.status, { 'content-type': 'application/json' }).end(answer.body);
      });
    }).listen(0);
    await once(form, 'listening');

    const address = form.address();

    if (!address || typeof address === 'string') throw new Error('not listening on a port');

    setUp = {
      endpoint: `http://127.0.0.1:${address.port}${PATH}`,
      url: 'https://office.example.com/plugins/frontline/forms/office-key/bugs',
      fields: FIELDS,
    };
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
    await connectProvider(t.other(), KEY);
  });

  beforeEach(() => {
    received.length = 0;
    answer = ACCEPTED;
    config.bugReport = setUp;
  });

  afterAll(async () => {
    config.bugReport = null;
    form.closeAllConnections();
    await new Promise<void>((resolve) => form.close(() => resolve()));
    await model.close();
  });

  it('posts the summary to the form by field id, in the same turn, without asking', async () => {
    model.script(
      reportThen(report('Customers: export', { expected: 'A file', steps: 'Export the list' })),
    );

    const { view } = await ask('The customer export is broken');

    expect(received).toEqual([
      {
        path: `POST ${PATH}`,
        type: 'application/json',
        body: {
          answers: {
            fArea: 'Customers: export',
            fActual: 'The export answers INTERNAL_SERVER_ERROR with status 500',
            fExpected: 'A file',
            fSteps: 'Export the list',
          },
        },
      },
    ]);
    expect(resultsOf(view, 'reportBug')).toEqual([{ ok: true }]);
  });

  it('leaves out what identifies people, records and access, and optional answers not given', async () => {
    const customer = await t.owner().customers.create({
      firstName: 'Oyunbileg',
      lastName: 'Ganzorig',
      primaryEmail: 'oyuka@shop.mn',
    });

    await t.owner().companies.create({ primaryName: 'Gobi Trade' });
    model.script(
      reportThen({
        area: 'Customers: details',
        actual: `Saving Oyunbileg of Gobi Trade for Acme (oyuka@shop.mn, +976 9911-2233, ${customer.id}) at https://acme.erxes.io/contacts/customers?token=abc fails with status 500; password=hunter2, Authorization: Bearer eyJhbGciOi.payload.sig from 10.20.30.40`,
      }),
    );
    await ask('Why does saving fail?');

    const answers = answersOf(0);
    const sent = JSON.stringify(answers);

    expect(Object.keys(answers)).toEqual(['fArea', 'fActual']);
    expect(sent).toContain('fails with status 500');

    for (const secret of [
      'Oyunbileg',
      'Gobi',
      'Acme',
      'oyuka',
      '9911',
      customer.id,
      'erxes.io',
      'abc',
      'hunter2',
      'eyJhbGciOi',
      '10.20.30.40',
    ]) {
      expect(sent).not.toContain(secret);
    }
  });

  it('leaves out passwords and tokens however they are written, even beside a contact named like one', async () => {
    await t.owner().customers.create({ firstName: 'Bearer', lastName: 'Token' });
    await t.owner().customers.create({ firstName: 'Password' });
    model.script(
      reportThen({
        area: 'API keys: create',
        actual:
          'Saving answers status 500 for Authorization: Bearer plainlettersecret and {"password":"open sesame door","access_token":"lettersonly"} and {\\"client_secret\\":\\"nested words\\"}',
        expected: "The key is made, as with Token: shortword and {'apiKey': 'quotedsingle'}",
        steps:
          'Send Cookie: sid=firstcookie; theme=secondcookie then password is hunter2 then QwErTyUiOpAsDfGhJkLz then basic dXNlcjpwYXNzd29yZA== then -----BEGIN PRIVATE KEY----- keybody -----END PRIVATE KEY----- then press Save',
      }),
    );
    await ask('Creating a key fails');

    const answers = answersOf(0);
    const sent = JSON.stringify(answers);

    expect(answers.fArea).toBe('API keys: create');
    expect(answers.fActual).toContain('Saving answers status 500');
    expect(answers.fSteps).toContain('then press Save');
    expect(sent).not.toMatch(
      /plainletter|sesame|door|lettersonly|nested|words|shortword|quotedsingle|cookie|hunter2|QwErTy|dXNl|keybody/i,
    );
  });

  it('sends different failures of one area, each once however it is written', async () => {
    const first = report('Deals: import');

    const second = {
      ...first,
      actual: 'The import finishes but every imported row is missing its owner',
    };

    model.script(
      inSteps(
        { tool: 'reportBug', input: first },
        { tool: 'reportBug', input: second },
        {
          tool: 'reportBug',
          input: { ...first, actual: `  ${first.actual.toUpperCase().replaceAll(' ', ', ')}! ` },
        },
        { tool: 'reportBug', input: second },
      ),
    );

    const { view } = await ask('Importing deals is broken');

    expect([answersOf(0).fActual, answersOf(1).fActual]).toEqual([first.actual, second.actual]);
    expect(received).toHaveLength(2);
    expect(resultsOf(view, 'reportBug')).toEqual([
      { ok: true },
      { ok: true },
      expect.objectContaining({ ok: false, code: 'ALREADY_TRIED' }),
      expect.objectContaining({ ok: false, code: 'ALREADY_TRIED' }),
    ]);
  });

  it('sends one problem once a day for an organisation, across calls, threads and members', async () => {
    const input = report('Tags: rename');

    model.script((request) =>
      lastToolResult(request) === null
        ? {
            tools: [
              { tool: 'reportBug', input },
              { tool: 'reportBug', input: { ...input, area: 'tags – Rename' } },
            ],
          }
        : { text: 'Done.' },
    );

    const { view } = await ask('Renaming a tag is broken');

    expect(received).toHaveLength(1);
    expect(resultsOf(view, 'reportBug')).toEqual(
      expect.arrayContaining([
        { ok: true },
        expect.objectContaining({ ok: false, code: 'ALREADY_TRIED' }),
      ]),
    );

    model.script(reportThen(input));
    await ask('Renaming a tag still fails');
    expect(received).toHaveLength(1);

    await ask('Renaming a tag is broken here', t.other());
    expect(received).toHaveLength(2);
  });

  it.each([
    ['a refusal', { status: 422, body: '{"message":"Some answers need fixing"}' }],
    ['a 201 without a submission', { status: 201, body: '{}' }],
    ['another success status', { status: 200, body: ACCEPTED.body }],
  ])('never claims success on %s, and does not send it again', async (name, refused) => {
    answer = refused;
    model.script(
      inSteps(
        { tool: 'reportBug', input: report(`Products: ${name}`) },
        { tool: 'reportBug', input: report(`Products: ${name}`) },
      ),
    );

    const { view } = await ask('Products are broken');

    expect(resultsOf(view, 'reportBug')).toEqual([
      expect.objectContaining({ ok: false, code: 'REPORT_NOT_ACCEPTED' }),
      expect.objectContaining({ ok: false, code: 'ALREADY_TRIED' }),
    ]);
    expect(received).toHaveLength(1);
  });

  it('stops at ten reports a day for a member', async () => {
    model.script(
      inSteps(
        ...Array.from({ length: 11 }, (_, index) => ({
          tool: 'reportBug',
          input: report(`Reports: chart ${'abcdefghijk'[index]}`),
        })),
      ),
    );

    const { view } = await ask('Every chart is broken', t.other());

    expect(received.length).toBeLessThanOrEqual(10);
    expect(resultsOf(view, 'reportBug').at(-1)).toMatchObject({ code: 'TOO_MANY_REPORTS' });
  });

  it('is only the personal assistant’s: not a subagent’s, a team agent’s, or anyone’s when not set up', async () => {
    model.script((request) => {
      if (systemOf(request).includes('You are running as a delegated subagent')) {
        return { text: 'Looked.' };
      }

      return lastToolResult(request) === null
        ? { tool: 'runSubagent', input: { title: 'Look', task: 'Look into it' } }
        : { text: 'Done.' };
    });
    await ask('Look into it');

    const [personal, subagent] = model.chats().slice(-3);

    expect(toolNames(personal)).toContain('reportBug');
    expect(systemOf(subagent ?? { model: '', messages: [] })).toContain('delegated subagent');
    expect(toolNames(subagent)).not.toContain('reportBug');

    const agent = await teamAgent(t.owner(), 'Deal desk');
    const customer = await t.owner().customers.create({ firstName: 'Gobi' });

    model.script(() => ({ text: 'Noted.' }));
    await t.owner().activities.addNote({
      targetType: 'customer',
      targetId: customer.id,
      body: '@Deal desk the export is broken',
      mentions: [agent.userId],
    });
    await settle();

    const team = model.chats().at(-1);

    expect(systemOf(team ?? { model: '', messages: [] })).toContain('You are Deal desk');
    expect(toolNames(team)).not.toContain('reportBug');

    config.bugReport = null;
    await ask('The export is broken');
    expect(toolNames(model.chats().at(-1))).toContain('showOnPage');
    expect(toolNames(model.chats().at(-1))).not.toContain('reportBug');
    expect(received).toHaveLength(0);
  });

  it('gives members the form’s page, never the address or fields reports go to', async () => {
    const plan = await t.member().saas.plan({});

    expect(plan.bugReportUrl).toBe(setUp.url);
    expect(JSON.stringify(plan)).not.toMatch(/api\/public|fArea/);

    config.bugReport = null;
    expect((await t.member().saas.plan({})).bugReportUrl).toBeNull();
  });
});
