import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';

const catalog = JSON.parse(await readFile(new URL('../data/catalog.json', import.meta.url), 'utf8'));
const media = JSON.parse(await readFile(new URL('../data/media.json', import.meta.url), 'utf8'));
const base = process.argv[2] ? new URL(process.argv[2]) : null;

async function document(path) {
  if (!base) return readFile(new URL('../dist/' + (path === '/' ? 'index' : '.' + path) + '.html', import.meta.url), 'utf8');
  const response = await fetch(new URL(path, base), { signal: AbortSignal.timeout(22000), redirect: 'manual' });
  assert.equal(response.status, 200, 'Unexpected public response for ' + path);
  return response.text();
}

async function verify(path) {
  const html = await document(path);
  assert.ok(html.includes('data-path="' + path + '"'), 'Wrong page returned for ' + path);
  assert.ok(html.includes('<title>') && html.includes('БОЗА'), 'Incorrect metadata for ' + path);
  return html;
}

assert.ok(catalog.products.length > 0, 'Catalog is empty');
assert.equal(new Set(catalog.products.map(({ id }) => id)).size, catalog.products.length, 'Duplicate product IDs');
const home = await verify('/');
if (base?.hostname.includes('-terbish1.vercel.app')) assert.ok(home.includes('noindex, nofollow'), 'Preview can be indexed');
for (const path of ['/products', '/about', '/category', '/contact', '/faq', '/shopping-cart', '/checkout', '/accounts/orders']) {
  await verify(path);
}

for (const product of catalog.products) {
  const path = '/products/' + product.category + '/' + product.id;
  const html = await verify(path);
  assert.ok(html.includes(media[product.images[0]].large), 'Missing product photo for ' + path);
  assert.notEqual(product.price, undefined, 'Missing price classification for ' + path);
  assert.ok(product.weightGrams > 0 && product.units > 0, 'Missing package size for ' + path);
}

for (const { large } of Object.values(media)) {
  if (base) {
    const response = await fetch(new URL(large, base), { method: 'HEAD', signal: AbortSignal.timeout(16000) });
    assert.equal(response.status, 200, 'Image is unavailable: ' + large);
  } else {
    assert.ok((await stat(new URL('../dist' + large, import.meta.url))).size > 0, 'Image is empty: ' + large);
  }
}
process.stdout.write('Verified ' + catalog.products.length + ' products, media and storefront routes at ' + (base?.origin ?? 'dist') + '.\n');
