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

const legacyContentTypes = loadSource(
  '../../../../utils/legacyContentTypes.ts',
  {},
);

// Notifies one paid invoice and returns the worker jobs it queued
async function notify(contentType) {
  const jobs = [];
  const invoice = {
    _id: 'invoice',
    contentType,
    contentTypeId: 'order',
    amount: 100,
    data: { posToken: 'pos' },
  };
  const models = {
    Invoices: {
      getInvoice: async () => invoice,
      updateOne: async () => undefined,
    },
  };
  const { notifyPaidInvoice } = loadSource('../paidInvoiceNotify.ts', {
    'erxes-api-shared/core-modules': {
      // same as erxes-api-shared's splitType
      splitType: (type) => type.replace(/\./g, ':').split(':'),
    },
    'erxes-api-shared/utils': {
      graphqlPubsub: { publish: () => undefined },
      sendWorkerQueue: (plugin, queue) => ({
        add: async (name, payload, options) => {
          jobs.push({ plugin, queue, name, payload, options });
        },
      }),
    },
    '~/constants': { PAYMENT_STATUS: { PAID: 'paid' } },
    '~/modules/payment/services/invoiceCallbackQueue': {
      enqueueInvoiceCallback: async () => undefined,
    },
    '~/utils/legacyContentTypes': legacyContentTypes,
  });
  await notifyPaidInvoice(models, 'tenant', 'invoice');
  return jobs;
}

test('a pos:orders invoice is sent to sales as sales:pos.orders, after a delay', async () => {
  const jobs = await notify('pos:orders');
  assert.equal(jobs.length, 1);

  const [job] = jobs;
  assert.equal(job.plugin, 'sales');
  assert.equal(job.queue, 'payments');
  assert.equal(job.name, 'callback');
  assert.equal(job.payload.data.contentType, 'sales:pos.orders');
  assert.equal(job.payload.data.contentTypeId, 'order');
  assert.equal(job.payload.data.status, 'paid');
  assert.equal(job.payload.data.data.posToken, 'pos');
  assert.equal(job.options.jobId, 'paid-invoice-invoice');
  assert.equal(job.options.delay, 60 * 1000);
});

test('other invoices go to their own plugin unchanged, without a delay', async () => {
  for (const [contentType, plugin] of [
    ['sales:pos.orders', 'sales'],
    ['sales:deal', 'sales'],
    ['cars:car', 'cars'],
  ]) {
    const [job] = await notify(contentType);
    assert.equal(job.plugin, plugin);
    assert.equal(job.payload.data.contentType, contentType);
    assert.equal(job.options.delay, undefined);
  }
});

test('only the old POS content type is mapped', () => {
  const { resolveContentType } = legacyContentTypes;
  assert.equal(resolveContentType('pos:orders'), 'sales:pos.orders');
  assert.equal(resolveContentType('sales:pos.orders'), 'sales:pos.orders');
  assert.equal(resolveContentType('cars:car'), 'cars:car');
});
