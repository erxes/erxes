const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const ts = require('typescript');

function loadSource(relativePath, dependencies) {
  const filename = path.resolve(__dirname, relativePath);
  const { outputText } = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });
  const module = { exports: {} };
  vm.runInNewContext(
    outputText,
    {
      module,
      exports: module.exports,
      Date,
      Object,
      Buffer,
      require: (name) => dependencies[name] || {},
    },
    { filename },
  );
  return module.exports;
}

const { updateMobileAmount } = loadSource('../utils.ts', {
  '~/modules/posclient/db/definitions/constants': {
    BILL_TYPES: { CITIZEN: '1', ENTITY: '3', INNER: '9' },
  },
  'erxes-api-shared/utils': {
    graphqlPubsub: { publish: () => undefined },
    sendTRPCMessage: async () => undefined,
  },
  '~/modules/posclient/debugError': { debugError: () => undefined },
});

// The payment callback for one paid invoice, as sales forwards it
const payment = {
  _id: 'invoice',
  contentTypeId: 'order',
  amount: 100,
  data: { posToken: 'pos' },
};

function fixture(order) {
  const updates = [];
  const state = {
    _id: 'order',
    posToken: 'pos',
    totalAmount: 200,
    mobileAmounts: [],
    paidAmounts: [],
    ...order,
  };
  const models = {
    Configs: { findOne: async () => ({ token: 'pos' }) },
    Orders: {
      findOne: () => ({ lean: async () => state }),
      updateOne: async (_selector, update) => {
        updates.push(update);
        if (update.$addToSet) {
          state.mobileAmounts = [
            ...state.mobileAmounts,
            update.$addToSet.mobileAmounts,
          ];
        }
        if (update.$set) {
          Object.assign(state, update.$set);
        }
      },
    },
  };
  return {
    updates,
    run: () => updateMobileAmount('tenant', models, [payment]),
  };
}

test('a paid order is left alone', async () => {
  const { updates, run } = fixture({ paidDate: new Date() });
  await run();
  assert.equal(updates.length, 0);
});

test('an invoice the webshop already recorded is not recorded again', async () => {
  for (const paid of [
    { _id: 'invoice', type: 'golomt', amount: 100 },
    {
      _id: 'other',
      type: 'golomt',
      amount: 100,
      info: { invoiceId: 'invoice' },
    },
  ]) {
    const { updates, run } = fixture({ paidAmounts: [paid] });
    await run();
    assert.equal(updates.length, 0);
  }
});

test('a payment the order does not have yet is recorded', async () => {
  const { updates, run } = fixture();
  await run();
  assert.equal(updates[0].$addToSet.mobileAmounts._id, 'invoice');
  assert.equal(updates[0].$addToSet.mobileAmounts.amount, 100);
  assert.equal(updates[1].$set.mobileAmount, 100);
});
