const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const ts = require('typescript');

const BILL_TYPES = { CITIZEN: '1', ENTITY: '3', INNER: '9' };

// Runs updateMobileAmount on one in-memory order
async function run(
  orderFields,
  { ebarimtConfig = {}, isLegacyInvoice = true } = {},
) {
  const filename = path.resolve(__dirname, '../../utils.ts');
  const { outputText } = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });

  const sent = [];
  const order = {
    _id: 'order1',
    posToken: 'token',
    totalAmount: 178000,
    billType: '1',
    ...orderFields,
  };

  const mocks = {
    './graphql/resolvers/mutations/orders': { getStatus: () => 'new' },
    '~/modules/posclient/db/definitions/constants': {
      BILL_TYPES,
      SUBSCRIPTION_INFO_STATUS: {},
    },
    'erxes-api-shared/utils': {
      graphqlPubsub: { publish: () => undefined },
      sendTRPCMessage: async (message) => sent.push(message),
    },
    '~/modules/posclient/utils/orderUtils': {
      checkOrderStatus: (o) => {
        if (o.paidDate) throw new Error('Order is already paid');
      },
      prepareEbarimtData: async () => ({}),
      // same rule as the real one: everything paid must equal the total
      validateOrderPayment: (o) => {
        const paid =
          (o.cashAmount || 0) +
          (o.mobileAmount || 0) +
          (o.paidAmounts || []).reduce((sum, i) => sum + i.amount, 0);
        if (paid !== o.totalAmount) throw new Error('Paid amount mismatch');
      },
    },
    '~/modules/posclient/debugError': { debugError: () => undefined },
    'node:crypto': require('node:crypto'),
    moment: () => ({ format: () => '' }),
  };

  const module = { exports: {} };
  vm.runInNewContext(outputText, {
    module,
    exports: module.exports,
    console: { log: () => undefined },
    require: (name) => mocks[name] || {},
  });

  const models = {
    Configs: { findOne: async () => ({ token: 'token', ebarimtConfig }) },
    OrderItems: { find: () => ({ lean: async () => [] }) },
    // eBarimt accepts everything, so only the code's own checks can refuse
    PutResponses: {
      putData: async () => ({ putData: { status: 'SUCCESS' } }),
    },
    Orders: {
      findOne: () => ({ lean: async () => ({ ...order }) }),
      getOrder: async () => ({ ...order }),
      updateOne: async (_selector, { $set, $addToSet }) => {
        Object.assign(order, $set);
        if ($addToSet) {
          order.mobileAmounts = [$addToSet.mobileAmounts];
        }
      },
    },
  };

  await module.exports.updateMobileAmount('tenant', models, [
    {
      _id: 'invoice1',
      contentTypeId: 'order1',
      amount: 178000,
      data: { posToken: 'token' },
      isLegacyInvoice,
    },
  ]);

  return { order, sent };
}

const recorded = (amount = 178000) => [
  { _id: 'invoice1', type: 'toki', amount, info: { invoiceId: 'invoice1' } },
];

test('settles an order whose payment the webshop recorded but did not settle', async () => {
  const { order, sent } = await run({ paidAmounts: recorded() });

  assert.ok(order.paidDate);
  assert.equal(order.mobileAmount, 0); // not recorded twice
  assert.equal(sent.length, 1);
  assert.equal(sent[0].action, 'createOrUpdateOrders');
  assert.ok(sent[0].input.order.paidDate);
});

test('leaves a recorded payment of any other shop alone', async () => {
  const { order, sent } = await run(
    { paidAmounts: recorded() },
    { isLegacyInvoice: false },
  );

  assert.equal(order.paidDate, undefined);
  assert.equal(sent.length, 0);
});

test('leaves an order the webshop already settled alone', async () => {
  const { sent } = await run({
    paidAmounts: recorded(),
    paidDate: new Date(),
  });

  assert.equal(sent.length, 0);
});

test('does not settle a recorded payment that does not cover the total', async () => {
  const { order, sent } = await run({ paidAmounts: recorded(100000) });

  assert.equal(order.paidDate, undefined);
  assert.equal(sent.length, 0);
});

test('does not settle a company receipt without a register number', async () => {
  const { order, sent } = await run(
    { paidAmounts: recorded(), billType: BILL_TYPES.ENTITY },
    {
      ebarimtConfig: {
        districtCode: '0101',
        companyRD: '1234567',
        merchantTin: '12345678901',
      },
    },
  );

  assert.equal(order.paidDate, undefined);
  assert.equal(sent.length, 0);
});

test('records and settles a payment the webshop did not record', async () => {
  const { order, sent } = await run({ paidAmounts: [] });

  assert.equal(order.mobileAmount, 178000);
  assert.ok(order.paidDate);
  assert.equal(sent.length, 1);
});
