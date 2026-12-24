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
const requests = [];
const logs = [];
let tokiReply;
// What Toki's payment-request/status answers, by requestId
let statuses = {};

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
      del: async (...keys) => keys.filter((k) => store.delete(k)).length,
    },
  },
  'erxes-api-shared/core-types': {},
  '~/connectionResolvers': {},
  '~/modules/payment/@types/transactions': {},
  '~/apis/qpayQuickqr/api': { QPayQuickQrAPI: class {} },
  '~/apis/base': {
    BaseAPI: class {
      async request(req) {
        requests.push(req);
        if (req.path.includes('auth/token')) {
          return reply(200, { code: 200, data: { accessToken: 'AT' } });
        }
        if (req.path.includes('merchant-qr')) {
          return reply(200, { code: 200, data: { requestId: 'RQ1' } });
        }
        if (req.path.endsWith('/status')) {
          const found = statuses[req.params.requestId];
          if (!found) {
            return reply(404, { code: 404, error: { message: 'Not found' } });
          }
          return found.http
            ? reply(found.http, null)
            : reply(200, { code: 200, data: found });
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
    if (k === '$or') return cond.some((f) => matches(doc, f));
    const value = getPath(doc, k);
    if (cond === null) return value == null;
    if (cond && typeof cond === 'object' && '$in' in cond) {
      return cond.$in.some((x) => (x === null ? value == null : x === value));
    }
    if (cond && typeof cond === 'object' && '$ne' in cond) {
      return value !== cond.$ne;
    }
    return value === cond;
  });

const KEYS = { tokiMerchantId: 'M1', tokiUsername: 'u', tokiPassword: 'p' };

const setup = (config = KEYS, response = {}) => {
  store.clear();
  logs.length = 0;
  fetched.length = 0;
  requests.length = 0;
  statuses = {};
  const order = (_id) => ({
    _id,
    amount: 102000,
    status: 'pending',
    paymentId: 'P1',
    paymentKind: 'toki',
    response: {},
  });
  const docs = { TX1: { ...order('TX1'), response }, TX2: order('TX2') };
  const find = (f) => Object.values(docs).find((d) => matches(d, f));
  const models = {
    Transactions: {
      getTransaction: async ({ _id }) => {
        if (!docs[_id]) throw new Error('Transaction not found');
        return structuredClone(docs[_id]);
      },
      findOne: async (f) => find(f) ?? null,
      updateOne: async (f, u) => {
        const doc = find(f);
        if (!doc) return { matchedCount: 0, modifiedCount: 0 };
        for (const [k, v] of Object.entries(u.$set || {})) setPath(doc, k, v);
        return { matchedCount: 1, modifiedCount: 1 };
      },
    },
    PaymentMethods: { getPayment: async () => ({ kind: 'toki', config }) },
  };
  return {
    doc: docs.TX1,
    docs,
    models,
    toki: new TokiAPI(config, undefined, models),
  };
};

// Toki's reply for a paid Toki-app payment of M1's 102000 order, shaped like
// a real one: { status, transNumber, fee, merchantId, amount }
const completed = (transNumber) => ({
  status: 'COMPLETED',
  transNumber,
  fee: 3145,
  merchantId: 'M1',
  amount: 102000,
});
const COMPLETED = {
  status: 200,
  body: { statusCode: 200, data: { status: 'COMPLETED' } },
};
const callback = (transRequestId, orderID = 'TX1') => ({
  orderID,
  transRequestId,
  amount: 102000,
});
const askedAbout = () =>
  requests.filter((r) => r.path.endsWith('/status')).at(-1).params.requestId;

test('production asks payment-request/status with the login token', async () => {
  const { doc } = setup();
  const toki = new TokiAPI({ ...KEYS, tokiUsername: ' u ' });
  statuses = { 'TR 1': completed('N1') };

  assert.deepEqual(
    await toki.checkMiniProgramPayment(doc, { transRequestId: 'TR 1' }),
    { status: 'paid', transNumber: 'N1' },
  );

  const [login, status] = requests.slice(-2);
  assert.equal(
    login.headers.Authorization,
    `Basic ${Buffer.from('u:p').toString('base64')}`,
  );
  assert.equal(status.method, 'GET');
  assert.equal(status.path, 'third-party-service/v1/payment-request/status');
  assert.deepEqual(status.params, { requestId: 'TR 1' });
  assert.equal(status.headers.Authorization, 'Bearer AT');
  assert.equal(fetched.length, 0);
});

test('production replies: pending, other merchant or amount, errors', async () => {
  const { doc, toki } = setup();
  const ask = async () =>
    (await toki.checkMiniProgramPayment(doc, { transRequestId: 'TR1' })).status;

  statuses = { TR1: { status: 'PENDING' } };
  assert.equal(await ask(), 'pending');
  statuses = { TR1: { ...completed('N1'), status: 'APPROVED' } };
  assert.equal(await ask(), 'paid');
  statuses = { TR1: { ...completed('N1'), transNumber: undefined } };
  await assert.rejects(ask(), /no transNumber/);
  statuses = { TR1: { ...completed('N1'), merchantId: 'OTHER' } };
  await assert.rejects(ask(), /merchant does not match/);
  statuses = { TR1: { ...completed('N1'), amount: 5 } };
  await assert.rejects(ask(), /amount does not match/);
  statuses = { TR1: { ...completed('N1'), amount: '102000' } };
  assert.equal(await ask(), 'paid');
  statuses = {};
  await assert.rejects(ask(), /Not found/);
  await assert.rejects(
    new TokiAPI({ tokiMerchantId: 'M1' }).checkMiniProgramPayment(doc, {
      transRequestId: 'TR1',
    }),
    /username and password are not set/,
  );
});

test('staging keeps the doc host, static key and customer token', async () => {
  const { doc } = setup();
  const staging = new TokiAPI({ tokiEnvironment: 'staging' });
  const ask = (token) =>
    staging.checkMiniProgramPayment(doc, { transRequestId: 'TR1', token });

  tokiReply = COMPLETED;
  assert.deepEqual(await ask('TOK'), { status: 'paid' });

  const { url, init } = fetched.at(-1);
  assert.equal(
    url,
    'https://staging-apps.toki.mn/jump/v1/shoppy/transaction-status?transRequestId=TR1',
  );
  assert.equal(init.headers.im_api_key, 'shoppy123');
  assert.equal(init.headers.authorization, 'bearer TOK');

  tokiReply = {
    status: 200,
    body: { code: 200, data: { status: 'COMPLETED', orderId: 'OTHER' } },
  };
  await assert.rejects(ask('TOK'), /another order/);
  await assert.rejects(ask(undefined), /no token/);
});

test('a bad callback first does not block the real one', async () => {
  const { doc, models, toki } = setup();

  await assert.rejects(
    tokiCallbackHandler(models, callback('FORGED')),
    /Not found/,
  );
  statuses = { REAL: { http: 503 } };
  await assert.rejects(
    tokiCallbackHandler(models, callback('REAL')),
    /HTTP 503/,
  );

  statuses = { REAL: completed('N1'), LATER: completed('N2') };
  assert.equal(await toki.checkInvoice(doc), 'paid');
  assert.equal(askedAbout(), 'REAL');
  assert.equal(doc.response.tokiTransRequestId, 'REAL');
  assert.equal(doc.response.tokiTransNumber, 'N1');

  await tokiCallbackHandler(models, callback('LATER')).catch(() => {});
  await toki.checkInvoice(doc);
  assert.equal(askedAbout(), 'REAL', 'a confirmed payment is never replaced');
});

test('one Toki payment pays one order, whichever of its ids is sent', async () => {
  const { docs, models } = setup();
  // Toki answers for a payment by its transRequestId or its transactionID
  statuses = { REQ: completed('N1'), TXN: completed('N1') };

  const results = await Promise.allSettled([
    tokiCallbackHandler(models, callback('REQ')),
    tokiCallbackHandler(models, callback('TXN', 'TX2')),
  ]);
  assert.deepEqual(
    results.map((r) => r.status),
    ['fulfilled', 'rejected'],
  );
  assert.match(results[1].reason.message, /already used for another order/);
  assert.equal(docs.TX1.status, 'paid');

  await assert.rejects(
    tokiCallbackHandler(models, callback('REQ', 'TX2')),
    /already used for another order/,
  );

  store.clear();
  await assert.rejects(
    tokiCallbackHandler(models, callback('TXN', 'TX2')),
    /already used for another order/,
    'the saved transNumber still refuses it once Redis has lost the claim',
  );
  assert.equal(docs.TX2.status, 'pending');
});

test("a paid QR can't be sent again as a Toki-app payment for another order", async () => {
  const { docs, models, toki } = setup(KEYS, {
    requestId: 'RQ1',
    transactionId: 'QT1',
  });
  // Toki answers for the QR payment by its requestId, transactionId or transNumber
  statuses = {
    RQ1: completed('NQ'),
    QT1: completed('NQ'),
    NQ: completed('NQ'),
  };

  assert.equal(await toki.checkInvoice(docs.TX1), 'paid');
  assert.equal(docs.TX1.response.tokiTransNumber, 'NQ');
  // Claimed in Redis too, which is what holds when both come at once
  for (const key of ['RQ1', 'QT1', 'number_NQ']) {
    assert.equal(store.get(`toki_mp_claim_${key}`), 'TX1');
  }

  for (const id of ['RQ1', 'QT1', 'NQ']) {
    await assert.rejects(
      tokiCallbackHandler(models, callback(id, 'TX2')),
      /already used for another order/,
    );
  }

  // Also with the claims gone from Redis, and for a QR paid before QR
  // payments were claimed (no saved transNumber): by its QR ids
  store.clear();
  delete docs.TX1.response.tokiTransNumber;
  for (const id of ['RQ1', 'QT1']) {
    await assert.rejects(
      tokiCallbackHandler(models, callback(id, 'TX2')),
      /already used for another order/,
    );
  }
  assert.equal(docs.TX2.status, 'pending');
});

test("a refused id leaves no claim, so the QR's own order still settles", async () => {
  const { docs, models, toki } = setup(KEYS, { requestId: 'RQ1' });
  statuses = { RQ1: completed('NQ') };

  // TX1's QR id sent as TX2's Toki-app payment before TX1 settled
  await assert.rejects(
    tokiCallbackHandler(models, callback('RQ1', 'TX2')),
    /already used for another order/,
  );

  assert.equal(await toki.checkInvoice(docs.TX1), 'paid');
  assert.equal(docs.TX1.response.tokiTransRequestId, 'RQ1');
});

test('an order a QR paid refuses a Toki-app payment, and the other way round', async () => {
  const qrFirst = setup(KEYS, { requestId: 'RQ1' });
  statuses = { RQ1: completed('NQ'), APP: completed('NA') };

  assert.equal(await qrFirst.toki.checkInvoice(qrFirst.docs.TX1), 'paid');
  await assert.rejects(
    tokiCallbackHandler(qrFirst.models, callback('APP')),
    /already paid with another Toki payment/,
  );
  assert.equal(qrFirst.docs.TX1.response.tokiTransRequestId, 'RQ1');

  // Toki-app first: the QR paid too is claimed for the order and logged for a
  // refund, so it pays no other order, and the order doesn't take it
  const appFirst = setup(KEYS, { requestId: 'RQ1' });
  statuses = {
    RQ1: completed('NQ'),
    NQ: completed('NQ'),
    APP: completed('NA'),
  };

  await tokiCallbackHandler(appFirst.models, callback('APP'));
  assert.equal(appFirst.docs.TX1.status, 'paid');
  assert.ok(logs.some((l) => l[0] === 'error' && /paid twice/.test(l[1])));
  await assert.rejects(
    tokiCallbackHandler(appFirst.models, callback('NQ', 'TX2')),
    /already used for another order/,
  );

  statuses.APP = { http: 503 };
  await assert.rejects(
    appFirst.toki.checkInvoice(appFirst.docs.TX1),
    /already paid with another Toki payment/,
  );
  assert.equal(appFirst.docs.TX1.response.tokiTransRequestId, 'APP');
});

test('two payments for one order: one is recorded, the other refused and logged', async () => {
  const { doc, models } = setup();
  statuses = {
    PAY_A: completed('NA'),
    PAY_B: completed('NB'),
    PAY_C: completed('NC'),
  };

  const results = await Promise.allSettled([
    tokiCallbackHandler(models, callback('PAY_A')),
    tokiCallbackHandler(models, callback('PAY_B')),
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
  await tokiCallbackHandler(models, callback('PAY_C'));
  assert.equal(doc.response.tokiTransRequestId, 'PAY_A');
  assert.ok(
    logs.some((l) => l[0] === 'warn' && l[2]?.transRequestId === 'PAY_C'),
  );

  logs.length = 0;
  await tokiCallbackHandler(models, callback('PAY_A'));
  assert.ok(
    !logs.some((l) => l[0] === 'warn'),
    'a retried callback is not a second payment',
  );
});

test('settings: production needs the username and password', async () => {
  assert.throws(
    () => validateTokiConfig({ tokiMerchantId: 'M1' }),
    /username and password are required/,
  );
  assert.throws(
    () => validateTokiConfig({ ...KEYS, tokiPassword: ' ' }),
    /username and password are required/,
  );
  assert.throws(
    () => validateTokiConfig({ tokiUsername: 'u', tokiPassword: 'p' }),
    /Merchant ID is required/,
  );
  validateTokiConfig(KEYS);
  validateTokiConfig({ tokiEnvironment: 'staging' });
  assert.throws(
    () => validateTokiConfig({ tokiEnvironment: 'staging', tokiUsername: 'u' }),
    /both the Toki username and password/,
  );
  await assert.rejects(
    new TokiAPI({ tokiMerchantId: 'M1' }).authorize(),
    /username and password are required/,
  );
  assert.equal((await new TokiAPI(KEYS).authorize()).message, 'Authorized');
});

test('createInvoice: production needs the login, staging works without it', async () => {
  const { doc } = setup();
  const invoice = (config) =>
    new TokiAPI(config, 'https://x/gateway').createInvoice(doc);

  const miniProgram = (merchantId) => ({
    merchantId,
    amount: 102000,
    orderId: 'TX1',
    description: 'Payment',
    callbackUrl: 'https://x/gateway/pl:payment/callback/toki',
  });

  const production = await invoice(KEYS);
  assert.deepEqual(production.miniProgram, miniProgram('M1'));
  assert.equal(production.requestId, 'RQ1');
  assert.equal(production.qrData, 'data:RQ1');

  await assert.rejects(
    invoice({ tokiMerchantId: 'M1' }),
    /username and password are not set/,
  );

  const staging = await invoice({ tokiEnvironment: 'staging' });
  assert.deepEqual(
    staging.miniProgram,
    miniProgram('61adea785b8283f5752485b3'),
  );
  assert.equal(staging.qrData, undefined);
});

test('an order paid by QR refuses a Toki-app payment and logs it', async () => {
  const { doc, models, toki } = setup();
  doc.status = 'paid';
  statuses = { APP: completed('N1') };

  await tokiCallbackHandler(models, callback('APP'));
  assert.ok(
    logs.some((l) => l[0] === 'warn' && l[2]?.transRequestId === 'APP'),
  );

  // The same while that callback was being checked: refused, not accepted too
  store.set(
    'toki_mp_unverified_TX1',
    JSON.stringify({ transRequestId: 'APP' }),
  );
  await assert.rejects(
    toki.checkInvoice(doc),
    /already paid with another Toki payment/,
  );
  assert.equal(doc.response.tokiTransRequestId, undefined);
});

test('the customer token is kept only for the staging check', async () => {
  const withToken = { ...callback('TR1'), token: 'SECRET' };

  const production = setup();
  statuses = { TR1: { status: 'PENDING' } };
  await tokiCallbackHandler(production.models, withToken);
  assert.ok(store.has('toki_mp_unverified_TX1'));
  assert.ok(!JSON.stringify([...store.values()]).includes('SECRET'));

  const staging = setup({ tokiEnvironment: 'staging' });
  tokiReply = {
    status: 200,
    body: { statusCode: 200, data: { status: 'PENDING' } },
  };
  await tokiCallbackHandler(staging.models, withToken);
  assert.match(store.get('toki_mp_unverified_TX1'), /SECRET/);
});

test('a stored callback does not hide the QR', async () => {
  const run = async (callbackStatus, qr, withCallback = true) => {
    const { doc, toki } = setup(KEYS, { requestId: 'RQ1' });
    if (withCallback) {
      store.set(
        'toki_mp_unverified_TX1',
        JSON.stringify({ transRequestId: 'CB' }),
      );
    }
    statuses = { RQ1: { status: qr } };
    if (callbackStatus) statuses.CB = callbackStatus;
    return toki.checkInvoice(doc);
  };

  assert.equal(await run(null, 'APPROVED'), 'paid');
  assert.equal(await run(null, 'COMPLETED'), 'paid');
  assert.equal(
    await run({ status: 'PENDING' }, 'EXPIRED'),
    'pending',
    'an expired QR must not end the re-checks',
  );
  await assert.rejects(run(null, 'PENDING'), /Not found/);
  assert.equal(await run(completed('N1'), 'EXPIRED'), 'paid');
  assert.equal(await run(null, 'EXPIRED', false), 'expired');
});

test('cpPayments hides the Toki password and an old API key', async () => {
  const queries = load(
    path.join(SRC, 'modules/payment/graphql/resolvers/queries/payments.ts'),
  ).default;
  const stored = [
    { _id: 'P1', kind: 'toki', config: { ...KEYS, tokiApiKey: 'OLD' } },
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
  assert.equal(admin[0].config.tokiPassword, 'p');
});
