import { mkdir, writeFile } from 'node:fs/promises';

const source = 'https://scosmetics.mn';
const tenant = 2938;

async function get(path) {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const response = await fetch(source + path, { signal: AbortSignal.timeout(24000) });
      const html = await response.text();
      const raw = html.match(/<script id="__NEXT_DATA__"[^>]*>([^<]+)<\/script>/)?.[1];
      if (!response.ok || !raw) throw new Error(String(response.status) + ' ' + path);
      const data = JSON.parse(raw).props.pageProps;
      if (data.shop?.id !== tenant) throw new Error('Unexpected public store at ' + path);
      return data;
    } catch (error) {
      if (attempt === 3) throw error;
      await new Promise((resolve) => setTimeout(resolve, 450 * (attempt + 1)));
    }
  }
}

function text(value) {
  return String(value ?? '').replace(/<\/(?:p|li|div|h[1-6]|tr)>|<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:td|th)>/gi, '  ').replace(/<[^>]*>/g, '')
    .replace(/&(?:amp|nbsp|quot|apos|#39|gt|lt);/g, (entity) => ({
      '&amp;': '&', '&nbsp;': ' ', '&quot;': '"', '&apos;': "'", '&#39;': "'", '&gt;': '>', '&lt;': '<',
    })[entity]).replace(/[ \t]+/g, ' ').replace(/\n\s*\n\s*\n/g, '\n\n').trim();
}

function photograph(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'cdn.zochil.shop' ? url.href : null;
  } catch {
    return null;
  }
}

function numeric(value) {
  const number = Number(value);
  return value == null || value === '' || !Number.isFinite(number) || number < 0 ? null : number;
}

function tree(rows, parent = null) {
  return rows.flatMap(({ id, name, image, children }) => [
    { id, name: text(name), image: photograph(image), parent }, ...tree(children ?? [], id),
  ]);
}

function gallery(item, row) {
  const raw = typeof item.images === 'string' ? JSON.parse(item.images || '[]') : item.images;
  const body = String(item.description ?? '');
  const inline = [...body.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)].map(([, image]) => image);
  return [...new Set([item.image, ...(raw ?? []).map((image) => typeof image === 'string' ? image : image.url),
    row.image, ...inline].map(photograph).filter(Boolean))];
}

function priceFields(item, hide) {
  const price = hide ? null : numeric(item.price);
  return {
    price: price > 0 ? price : null,
    sale: hide ? null : numeric(item.sale_price),
    saleStart: item.sale_start_at ?? null,
    saleEnd: item.sale_expire_at ?? null,
  };
}

function stockOf(item, fallback) {
  return item.has_inventory ? numeric(item.total_stock ?? fallback ?? item.stock) : null;
}

function variantStock(product, variant) {
  if (!variant.has_inventory) return null;
  const stock = numeric(variant.total_stock ?? variant.stock);
  if (stock !== null) return stock;
  const amounts = (product.inventories ?? []).filter(({ status, variant_id }) =>
    status === 'enabled' && variant_id === variant.id).map((row) => numeric(row.stock)).filter((value) => value !== null);
  return amounts.length ? amounts.reduce((sum, value) => sum + value, 0) : null;
}

function specs(values) {
  return (Array.isArray(values) ? values : []).flatMap((field) => {
    const label = text(field.name ?? field.title ?? field.key ?? field.label);
    const value = typeof field.value === 'number' || typeof field.value === 'string' ? text(field.value) : '';
    return label && value ? [{ label, value }] : [];
  });
}

async function batches(rows, getOne, size) {
  const results = [];
  for (let start = 0; start < rows.length; start += size) {
    results.push(...await Promise.all(rows.slice(start, start + size).map(getOne)));
    if (rows.length >= 100 && (start / size) % 8 === 7) process.stdout.write('Processed ' + results.length + '/' + rows.length + ' product pages.\n');
  }
  return results;
}

const [first, home, about, cart] = await Promise.all([
  get('/products?sort_field=id&sort_direction=desc'), get('/'), get('/about'), get('/shopping-cart'),
]);
const total = Number(first.totalCount);
if (!Number.isSafeInteger(total) || total < 1 || !first.products.length) throw new Error('Invalid S cosmetics catalog total');
const pages = Math.ceil(total / first.products.length);
const subsequent = await batches(Array.from({ length: pages - 1 }, (_, index) => index + 2),
  (page) => get('/products?sort_field=id&sort_direction=desc&page=' + page), 7);
const rows = [first, ...subsequent].flatMap((page) => page.products);
if (rows.length !== total || new Set(rows.map(({ id }) => id)).size !== total) throw new Error('Catalog changed during import');

const shop = home.shop;
const categories = tree(first.categories);
const brands = first.brands.map(({ id, name, image }) => ({ id, name: text(name), image: photograph(image) }));
const reviewedCategories = new Map([
  [187956, 9211], [105414, 9214], [223434, 9219], [307629, 307629], [105415, 9217],
  [338378, 10683], [279826, 9222], [183085, 9220], [105426, 9218], [214129, 9223],
  [342104, 342104], [329639, 329639], [327770, 327770], [315663, 315663],
]);
for (const [category, brand] of reviewedCategories) {
  const item = categories.find(({ id }) => id === category);
  if (category === brand && item && !brands.some(({ id }) => id === brand)) {
    brands.push({ id: brand, name: item.name, image: item.image });
  }
}
function catalogBrand(item, categoryIds) {
  if (item.brand_id && brands.some(({ id }) => id === item.brand_id)) return item.brand_id;
  const identified = new Set();
  for (let category of categoryIds) {
    const visited = new Set();
    while (category && !visited.has(category)) {
      visited.add(category);
      const brand = reviewedCategories.get(category);
      if (brand) identified.add(brand);
      category = categories.find(({ id }) => id === category)?.parent;
    }
  }
  if (identified.size === 1) return [...identified][0];
  const name = item.name.toLowerCase();
  const named = brands.filter(({ name: label }) => name.startsWith(label.toLowerCase() + ' '));
  return named.length === 1 ? named[0].id : null;
}

const imported = await batches(rows, async (row) => {
  const route = row.category_id ?? 0;
  const detail = await get('/products/' + route + '/' + row.id);
  const item = detail.data ?? detail.product;
  if (item?.id !== row.id) throw new Error('Mismatched product ' + row.id);
  const images = gallery(item, row);
  const categoryIds = [...new Set([route, ...(row.category_ids ?? []), ...(item.category_ids ?? [])])];
  const hide = Boolean(item.hide_price || shop.hide_price);
  const variants = (item.variants ?? []).map((variant) => ({
    id: variant.id,
    name: text(variant.name) || (variant.options ?? []).map(({ value }) => text(value)).join(' · '),
    sku: text(variant.sku) || null,
    enabled: variant.status === 'enabled',
    ...priceFields(variant, hide),
    stock: variantStock(item, variant),
    image: photograph(variant.image),
    options: (variant.options ?? []).map(({ title, value }) => ({ title: text(title), value: text(value) })),
  }));
  const description = text(item.description) || text(item.short_description);
  const reviews = (detail.initialReviews ?? []).flatMap((review) => {
    const rating = numeric(review.rating);
    const body = text(review.comment ?? review.content ?? review.description ?? review.message ?? review.text);
    return rating && rating <= 5 && body ? [{ rating, body }] : [];
  });
  return {
    listing: {
      id: item.id, name: item.name, sku: text(item.sku || item.main_sku) || null, category: route,
      categories: categoryIds, brand: catalogBrand(item, categoryIds), merchantBrand: item.brand_id ?? null,
      ...priceFields(item, hide),
      stock: stockOf(item, row.total_stock), enabled: item.status === 'enabled',
      minimum: Math.max(1, numeric(item.cart_min_limit) ?? 1), created: item.created_at,
      featured: Boolean(item.featured), verifiedOrders: numeric(item.order_verified_count ?? row.order_verified_count) ?? 0,
      image: images[0] ?? null, variants,
    },
    detail: {
      images, description, specs: [...specs(item.specs), ...specs(item.attributes)],
      extraDescription: text(item.extra_description), reviews,
      reviewCount: numeric(detail.initialReviewTotal ?? item.review_count) ?? 0,
    },
  };
}, 14);

const snapshot = {
  source, products: imported.map(({ listing }) => listing), categories, brands,
  photography: {
    hero: photograph(home.banners?.[0]?.image), logo: photograph(shop.logo), about: photograph(about.page?.image),
  },
  shop: {
    name: text(shop.name), description: text(shop.description), address: text(shop.address),
    phone: text(shop.phone), email: text(shop.email),
    instagram: 'https://www.instagram.com/scosmetics2014/', facebook: 'https://www.facebook.com/scosmetics2014',
    checkoutStatus: shop.checkout_status,
    methods: (cart.methods ?? []).map(({ provider, checkout_status }) => ({ provider, status: checkout_status })),
    terms: text(shop.terms_of_service), deliveryTerms: text(shop.delivery_rule), paymentTerms: text(shop.payment_rule),
    delivery: (shop.delivery_options ?? []).map((option) => ({
      id: option.id, title: text(option.delivery_title), details: text(option.delivery_description),
      fee: numeric(option.delivery_price), publishedLimit: numeric(option.delivery_price_limit),
    })),
  },
};

await mkdir(new URL('../data/', import.meta.url), { recursive: true });
await Promise.all([
  writeFile(new URL('../data/catalog.json', import.meta.url), JSON.stringify(snapshot, null, 2) + '\n'),
  writeFile(new URL('../data/details.json', import.meta.url), JSON.stringify(
    Object.fromEntries(imported.map(({ listing, detail }) => [listing.id, detail])), null, 2) + '\n'),
]);
process.stdout.write('Imported ' + snapshot.products.length + ' products across ' + categories.length + ' source categories.\n');
