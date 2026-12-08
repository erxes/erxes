const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const { test, after } = require('node:test');
const ts = require('typescript');

// Runs the real Toki code (and cpPayments) with Toki's API, Redis and the
// models replaced by fakes, so the payment rules can be checked offline.

const SRC = path.resolve(__dirname, '../../..');

const store = new Map();
const fetched = [];
const logs = [];
let tokiReply;
let qrStatus = 'PENDING';

const reply = (status, body) => ({
  status,
  ok: status >= 200 && status < 300,
  json: async () => body,
});

const fakes = {
  'node-fetch': {
    __esModule: true,
    default: async (url, init) => {
      fetched.push({ url, init });
      return reply(tokiReply.status, tokiReply.body);
    },
  },
  qrcode: { toDataURL: async (s) => `data:${s}` },
  'erxes-api-shared/utils': {
    redis: {
      get: async (k) => store.get(k) ?? null,
      set: async (k, v, ...rest) => {
        if (rest.includes('NX') && store.has(k)) return null;
        store.set(k, v);
        return 'OK';
      },
    },
  },
  'erxes-api-shared/core-types': {},
  '~/connectionResolvers': {},
  '~/modules/payment/@types/transactions': {},
  '~/apis/qpayQuickqr/api': { QPayQuickQrAPI: class {} },
  '~/apis/base': {
    BaseAPI: class {
      async request({ path: p }) {
        if (p.includes('auth/token')) {
          return reply(200, { code: 200, data: { accessToken: 'AT' } });
        }
        if (p.includes('merchant-qr')) {
          return reply(200, { code: 200, data: { requestId: 'RQ1' } });
        }
        if (p.endsWith('/status')) {
          return reply(200, { code: 200, data: { status: qrStatus } });
        }
        return reply(500, null);
      }
    },
  },
};

const load = (file) => {
  const js = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  }).outputText;
  const m = new Module(file);
  m.filename = file;
  m.require = (id) => {
    if (fakes[id]) return fakes[id];
    if (id === '~/constants') return load(path.join(SRC, 'constants.ts'));
    return require(id);
  };
  m._compile(js, file);
  return m.exports;
};

const console0 = { log: console.log, warn: console.warn, error: console.error };
for (const level of ['log', 'warn', 'error']) {
  console[level] = (...args) => logs.push([level, ...args]);
}
after(() => Object.assign(console, console0));

const api = load(path.join(SRC, 'apis/toki/api.ts'));
const { TokiAPI, tokiCallbackHandler, validateTokiConfig } = api;

// One in-memory Transactions collection, with the query operators used here
const getPath = (doc, p) =>
  p.split('.').reduce((o, k) => (o == null ? undefined : o[k]), doc);
const setPath = (doc, p, v) => {
  const keys = p.split('.');
  const last = keys.pop();
  let o = doc;
  for (const k of keys) o = o[k] ?? (o[k] = {});
  o[last] = v;
};
const matches = (doc, filter) =>
  Object.entries(filter).every(([k, cond]) => {
    const value = getPath(doc, k);
    if (cond && typeof cond === 'object' && '$in' in cond) {
      return cond.$in.some((x) => (x === null ? value == null : x === value));
    }
    if (cond && typeof cond === 'object' && '$ne' in cond) {
      return value !== cond.$ne;
    }
    return value === cond;
  });

const KEYS = { tokiMerchantId: 'M1', tokiApiKey: 'KEY' };
const WITH_QR = { ...KEYS, tokiUsername: 'u', tokiPassword: 'p' };

const setup = (config = KEYS, response = {}) => {
  store.clear();
  logs.length = 0;
  const doc = {
    _id: 'TX1',
    amount: 102000,
    status: 'pending',
    paymentId: 'P1',
    response,
  };
  const models = {
    Transactions: {
      getTransaction: async () => structuredClone(doc),
      findOne: async (f) => (matches(doc, f) ? doc : null),
      updateOne: async (f, u) => {
        if (!matches(doc, f)) return { matchedCount: 0, modifiedCount: 0 };
        for (const [k, v] of Object.entries(u.$set || {})) setPath(doc, k, v);
        return { matchedCount: 1, modifiedCount: 1 };
      },
    },
    PaymentMethods: { getPayment: async () => ({ kind: 'toki', config }) },
  };
  return { doc, models, toki: new TokiAPI(config, undefined, models) };
};

const COMPLETED = {
  status: 200,
  body: { statusCode: 200, data: { status: 'COMPLETED' } },
};
const PENDING = {
  status: 200,
  body: { statusCode: 200, data: { status: 'PENDING' } },
};
const REJECTED = {
  status: 401,
  body: { statusCode: 401, message: 'Invalid token provided' },
};
const callback = (transRequestId, token = 'TOK') => ({
  orderID: 'TX1',
  transRequestId,
  token,
  amount: 102000,
});
const askedAbout = () =>
  new URL(fetched.at(-1).url).searchParams.get('transRequestId');

test('production asks the shop API with the customer token and the API key', async () => {
  const { doc } = setup();
  const toki = new TokiAPI({ tokiMerchantId: 'M1', tokiApiKey: ' KEY ' });
  tokiReply = COMPLETED;

  assert.equal(
    await toki.checkMiniProgramPayment(doc, {
      transRequestId: 'TR 1',
      token: 'TOK',
    }),
    'paid',
  );

  const { url, init } = fetched.at(-1);
  assert.equal(
    url,
    'https://ms-api.toki.mn/third-party-service/v1/shoppy/transaction-status?transRequestId=TR%201',
  );
  assert.equal(init.headers.Authorization, 'Bearer TOK');
  assert.equal(init.headers['api-key'], 'KEY');
});

test('staging keeps the doc host and static key', async () => {
  const { doc } = setup();
  tokiReply = COMPLETED;

  await new TokiAPI({ tokiEnvironment: 'staging' }).checkMiniProgramPayment(
    doc,
    { transRequestId: 'TR1', token: 'TOK' },
  );

  const { url, init } = fetched.at(-1);
  assert.equal(
    url,
    'https://staging-apps.toki.mn/jump/v1/shoppy/transaction-status?transRequestId=TR1',
  );
  assert.equal(init.headers.im_api_key, 'shoppy123');
});

test('Toki replies: pending, rejected, other amount or order', async () => {
  const { doc, toki } = setup();
  const ask = () =>
    toki.checkMiniProgramPayment(doc, { transRequestId: 'TR1', token: 'TOK' });

  tokiReply = PENDING;
  assert.equal(await ask(), 'pending');
  tokiReply = REJECTED;
  await assert.rejects(ask(), /Invalid token provided/);
  tokiReply = {
    status: 200,
    body: { code: 200, data: { status: 'COMPLETED', amount: 5 } },
  };
  await assert.rejects(ask(), /amount does not match/);
  tokiReply = {
    status: 200,
    body: { code: 200, data: { status: 'COMPLETED', orderId: 'OTHER' } },
  };
  await assert.rejects(ask(), /another order/);
  await assert.rejects(
    new TokiAPI({ tokiMerchantId: 'M1' }).checkMiniProgramPayment(doc, {
      transRequestId: 'TR1',
      token: 'TOK',
    }),
    /API key is not set/,
  );
});

test('the reply shape is logged without the token', async () => {
  const { doc, toki } = setup();
  tokiReply = {
    status: 200,
    body: { statusCode: 200, data: { status: 'COMPLETED', amount: 102000 } },
  };

  await toki.checkMiniProgramPayment(doc, {
    transRequestId: 'TR1',
    token: 'SECRET',
  });

  const line = logs.find((l) => l[1] === '[TOKI][MP] transaction-status reply');
  assert.deepEqual(line[2].dataFields, ['status', 'amount']);
  assert.ok(!JSON.stringify(logs).includes('SECRET'));
});

test('a bad callback first does not block the real one', async () => {
  const { doc, models, toki } = setup();

  tokiReply = REJECTED;
  await assert.rejects(
    tokiCallbackHandler(models, callback('FORGED', 'BAD')),
    /Invalid token/,
  );
  tokiReply = { status: 503, body: null };
  await assert.rejects(
    tokiCallbackHandler(models, callback('REAL')),
    /HTTP 503/,
  );

  tokiReply = COMPLETED;
  assert.equal(await toki.checkInvoice(doc), 'paid');
  assert.equal(askedAbout(), 'REAL');
  assert.equal(doc.response.tokiTransRequestId, 'REAL');

  await tokiCallbackHandler(models, callback('LATER')).catch(() => {});
  await toki.checkInvoice(doc);
  assert.equal(askedAbout(), 'REAL', 'a confirmed payment is never replaced');
});

test('two payments for one order: one is recorded, the other refused and logged', async () => {
  const { doc, models } = setup();
  tokiReply = COMPLETED;

  const results = await Promise.allSettled([
    tokiCallbackHandler(models, callback('PAY_A', 'TA')),
    tokiCallbackHandler(models, callback('PAY_B', 'TB')),
  ]);

  assert.deepEqual(results.map((r) => r.status).sort(), [
    'fulfilled',
    'rejected',
  ]);
  assert.match(
    results.find((r) => r.status === 'rejected').reason.message,
    /already paid with another Toki payment/,
  );
  assert.equal(doc.status, 'paid');
  assert.equal(doc.response.tokiTransRequestId, 'PAY_A');

  logs.length = 0;
  await tokiCallbackHandler(models, callback('PAY_C', 'TC'));
  assert.equal(doc.response.tokiTransRequestId, 'PAY_A');
  assert.ok(
    logs.some((l) => l[0] === 'warn' && l[2]?.transRequestId === 'PAY_C'),
  );

  logs.length = 0;
  await tokiCallbackHandler(models, callback('PAY_A', 'TA'));
  assert.ok(
    !logs.some((l) => l[0] === 'warn'),
    'a retried callback is not a second payment',
  );
});

test('settings: production without QR needs the API key', async () => {
  assert.throws(
    () => validateTokiConfig({ tokiMerchantId: 'M1' }),
    /API key is required/,
  );
  assert.throws(
    () => validateTokiConfig({ tokiMerchantId: 'M1', tokiApiKey: ' ' }),
    /API key is required/,
  );
  validateTokiConfig(KEYS);
  validateTokiConfig({
    tokiMerchantId: 'M1',
    tokiUsername: 'u',
    tokiPassword: 'p',
  });
  validateTokiConfig({ tokiEnvironment: 'staging' });
  assert.throws(
    () => validateTokiConfig({ ...KEYS, tokiUsername: 'u' }),
    /both username and password/,
  );
  await assert.rejects(
    new TokiAPI({ tokiMerchantId: 'M1' }).authorize(),
    /API key is required/,
  );
});

test('createInvoice offers the mini program only when it can be confirmed', async () => {
  const { doc } = setup();
  const invoice = (config) =>
    new TokiAPI(config, 'https://x/gateway').createInvoice(doc);

  const both = await invoice(WITH_QR);
  assert.ok(both.miniProgram && both.qrData);
  assert.equal(
    both.miniProgram.callbackUrl,
    'https://x/gateway/pl:payment/callback/toki',
  );

  const qrOnly = await invoice({
    tokiMerchantId: 'M1',
    tokiUsername: 'u',
    tokiPassword: 'p',
  });
  assert.ok(!qrOnly.miniProgram && qrOnly.qrData);

  await assert.rejects(invoice({ tokiMerchantId: 'M1' }), /API key is not set/);
  assert.ok((await invoice({ tokiEnvironment: 'staging' })).miniProgram);
});

test('a stored callback does not hide the QR', async () => {
  const run = async (callbackReply, qr, withCallback = true) => {
    const { doc, toki } = setup(WITH_QR, { requestId: 'RQ1' });
    if (withCallback) {
      store.set(
        'toki_mp_unverified_TX1',
        JSON.stringify({ transRequestId: 'CB', token: 'T' }),
      );
    }
    tokiReply = callbackReply;
    qrStatus = qr;
    return toki.checkInvoice(doc);
  };

  assert.equal(await run(REJECTED, 'APPROVED'), 'paid');
  assert.equal(
    await run(PENDING, 'EXPIRED'),
    'pending',
    'an expired QR must not end the re-checks',
  );
  await assert.rejects(run(REJECTED, 'PENDING'), /Invalid token provided/);
  assert.equal(await run(COMPLETED, 'EXPIRED'), 'paid');
  assert.equal(await run(REJECTED, 'EXPIRED', false), 'expired');
});

test('cpPayments hides the Toki API key and QR password', async () => {
  const queries = load(
    path.join(SRC, 'modules/payment/graphql/resolvers/queries/payments.ts'),
  ).default;
  const stored = [
    { _id: 'P1', kind: 'toki', config: { ...WITH_QR } },
    { _id: 'P2', kind: 'qpay', config: { merchant: 'X' } },
    { _id: 'P3', kind: 'golomt' },
  ];
  const models = {
    PaymentMethods: {
      find: () => ({ sort: () => ({ lean: async () => stored }) }),
    },
  };

  const portal = await queries.cpPayments({}, {}, { models });
  assert.deepEqual(portal[0].config, {
    tokiMerchantId: 'M1',
    tokiUsername: 'u',
  });
  assert.deepEqual(portal[1].config, { merchant: 'X' });
  assert.equal(portal[2].config, undefined);

  const admin = await queries.payments({}, {}, { models });
  assert.equal(admin[0].config.tokiApiKey, 'KEY');
});
