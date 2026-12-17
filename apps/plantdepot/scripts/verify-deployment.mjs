import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const snapshot = JSON.parse(await readFile(new URL('../data/catalog.json', import.meta.url), 'utf8'));
const media = JSON.parse(await readFile(new URL('../data/media.json', import.meta.url), 'utf8'));
const base = process.argv[2] ? new URL(process.argv[2]) : null;
const documentPath = (path) => path === '/' ? 'index.html' : `.${path}.html`;

async function document(path) {
  if (!base) return readFile(new URL(`../dist/${documentPath(path)}`, import.meta.url), 'utf8');
  const response = await fetch(new URL(path, base), { signal: AbortSignal.timeout(20000), redirect: 'manual' });
  assert.equal(response.status, 200, `Unexpected public response for ${path}`);
  return response.text();
}

async function verify(path) {
  const html = await document(path);
  assert.ok(html.includes(`data-path="${path}"`), `Wrong page returned for ${path}`);
  assert.ok(html.includes('<title>') && html.includes('Mandala'), `Missing page metadata for ${path}`);
  return html;
}

assert.equal(new Set(snapshot.products.map(({ id }) => id)).size, snapshot.products.length, 'Duplicate product IDs');
assert.ok(snapshot.products.length > 0, 'Catalog is empty');

for (const path of ['/', '/products', '/category', '/brands', '/inspiration', '/posts', '/videos', '/about', '/info', '/wishlist', '/shopping-cart', '/checkout', '/account']) {
  await verify(path);
}

for (let start = 0; start < snapshot.products.length; start += 10) {
  await Promise.all(snapshot.products.slice(start, start + 10).map(async (product) => {
    const path = `/products/${product.category}/${product.id}`;
    const html = await verify(path);
    const image = media[product.images[0]]?.large ?? product.images[0];
    assert.ok(image && html.includes(image), `Product image missing for ${path}`);
    assert.notEqual(product.price, undefined, `Catalog price missing for ${path}`);
  }));
}

if (base) {
  const previews = base.hostname.includes('-terbish1.vercel.app');
  const home = await verify('/');
  if (previews) assert.ok(home.includes('noindex, nofollow'), 'Preview can be indexed');
  const image = await fetch(new URL(media[snapshot.products.find(({ id }) => id === 922023).images[5]].large, base), { method: 'HEAD', signal: AbortSignal.timeout(15000) });
  assert.equal(image.status, 200, 'Hero image is not public');
}
console.log(`Verified ${snapshot.products.length} product pages, media references and storefront routes ${base ? 'at ' + base.origin : 'in dist'}.`);