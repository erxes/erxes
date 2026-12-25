import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';

const catalog = JSON.parse(await readFile(new URL('../data/catalog.json', import.meta.url), 'utf8'));
const media = JSON.parse(await readFile(new URL('../data/media.json', import.meta.url), 'utf8'));
const base = process.argv[2] ? new URL(process.argv[2]) : null;

async function document(path) {
  if (!base) return readFile(new URL('../dist/' + (path === '/' ? 'index' : '.' + path) + '.html', import.meta.url), 'utf8');
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(new URL(path, base), { signal: AbortSignal.timeout(20000), redirect: 'manual' });
      assert.equal(response.status, 200, 'Unexpected response for ' + path);
      return await response.text();
    } catch (error) {
      if (attempt === 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)));
    }
  }
}

async function verify(path) {
  const html = await document(path);
  assert.ok(html.includes('data-path="' + path + '"'), 'Wrong page returned for ' + path);
  assert.ok(html.includes('<title>') && html.includes('S cosmetics'), 'Missing metadata for ' + path);
  return html;
}

assert.ok(catalog.products.length > 0, 'Catalog is empty');
assert.equal(new Set(catalog.products.map(({ id }) => id)).size, catalog.products.length, 'Duplicate product IDs');
const home = await verify('/');
if (base?.hostname.includes('-terbish1.vercel.app')) assert.ok(home.includes('noindex, nofollow'), 'Preview can be indexed');
for (const path of ['/products', '/about', '/brands', '/contact', '/shopping-cart', '/checkout', '/accounts/orders', '/saled-products']) {
  await verify(path);
}
for (const { id } of catalog.brands) await verify('/brands/' + id);

for (let start = 0; start < catalog.products.length; start += 10) {
  await Promise.all(catalog.products.slice(start, start + 10).map(async (product) => {
    const path = '/products/' + product.category + '/' + product.id;
    const html = await verify(path);
    const image = media[product.image]?.large ?? product.image;
    assert.ok(image && html.includes(image), 'Missing product photo for ' + path);
    assert.ok(html.includes('product-detail-data'), 'Missing detail payload for ' + path);
    assert.notEqual(product.price, undefined, 'Missing price classification for ' + path);
  }));
}

for (const { small, large } of Object.values(media)) {
  if (!base) {
    for (const path of [small, large].filter(Boolean)) {
      assert.ok((await stat(new URL('../dist' + path, import.meta.url))).size > 0, 'Image is empty: ' + path);
    }
  }
}
process.stdout.write('Verified ' + catalog.products.length + ' products, brand pages and storefront routes at ' + (base?.origin ?? 'dist') + '.\n');
