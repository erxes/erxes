const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

// legacyContentTypes.ts imports nothing: compiled, it runs on its own.
const source = readFileSync(`${__dirname}/../legacyContentTypes.ts`, 'utf8');
const legacy = { exports: {} };

vm.runInNewContext(
  ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText,
  { module: legacy, exports: legacy.exports },
);

const { paidCallbackRoute, resolveContentType } = legacy.exports;

test('a paid pos:orders invoice is called back to sales as sales:pos.orders, after a minute', () => {
  const route = paidCallbackRoute('pos:orders');

  assert.equal(route.contentType, 'sales:pos.orders');
  assert.equal(route.delay, 60 * 1000);
});

test('other paid invoices are called back unchanged, right away', () => {
  for (const contentType of ['sales:pos.orders', 'sales:deal', 'cars:car']) {
    const route = paidCallbackRoute(contentType);

    assert.equal(route.contentType, contentType);
    assert.equal(route.delay, undefined);
  }
});

test('only the old POS content type is mapped', () => {
  assert.equal(resolveContentType('pos:orders'), 'sales:pos.orders');
  assert.equal(resolveContentType('sales:pos.orders'), 'sales:pos.orders');
  assert.equal(resolveContentType('cars:car'), 'cars:car');
});
