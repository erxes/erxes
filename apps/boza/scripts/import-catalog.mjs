import { mkdir, writeFile } from 'node:fs/promises';

const origin = 'https://bozamongolia.zochil.shop';
const tenant = 5335;

async function get(path) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(origin + path, { signal: AbortSignal.timeout(18000) });
      const html = await response.text();
      const raw = html.match(/<script id="__NEXT_DATA__"[^>]*>([^<]+)<\/script>/)?.[1];
      if (!response.ok || !raw) throw new Error(String(response.status) + ' ' + path);
      const data = JSON.parse(raw).props.pageProps;
      if (data.shop?.id !== tenant) throw new Error('Unexpected public BOZA store at ' + path);
      return data;
    } catch (error) {
      if (attempt === 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 450 * (attempt + 1)));
    }
  }
}

function text(value) {
  return String(value ?? '').replace(/<\/(?:p|li|div|h[1-6]|tr)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '').replace(/&(?:amp|nbsp|quot|apos|#39);/g, (entity) => ({
      '&amp;': '&', '&nbsp;': ' ', '&quot;': '"', '&apos;': "'", '&#39;': "'",
    })[entity]).replace(/[ \t]+/g, ' ').trim();
}

function photograph(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'cdn.zochil.shop' ? url.href : null;
  } catch {
    return null;
  }
}

function number(value) {
  const numeric = Number(value);
  return value == null || value === '' || !Number.isFinite(numeric) || numeric < 0 ? null : numeric;
}

function categoryTree(rows, parent = null) {
  return rows.flatMap(({ id, name, children }) => [
    { id, name: text(name), parent }, ...categoryTree(children ?? [], id),
  ]);
}

function labelValue(description, label, next) {
  const marker = description.indexOf(label);
  if (marker === -1) return null;
  const start = marker + label.length;
  const finish = description.indexOf(next, start);
  return description.slice(start, finish === -1 ? undefined : finish).replace(/\s+/g, ' ').trim() || null;
}

function safeIngredient(value) {
  if (!value) return null;
  return /^(?:(?:Улаан буудай|хөх тариа|цэвэршүүлсэн ус|Нэрс жимс|Аньс жимс|Нимбэгний хүчил|калийн сорбат \(E202\))(?:[,.]\s*|$))+$/iu.test(value) ? value : null;
}

async function product(row, hide, categories) {
  const detail = await get('/products/' + row.category_id + '/' + row.id);
  const item = detail.data ?? detail.product;
  if (item?.id !== row.id || item.category_id !== row.category_id || !categories.some(({ id }) => id === item.category_id)) {
    throw new Error('Mismatched BOZA listing ' + row.id);
  }
  if (item.variants?.length || item.all_options?.length) throw new Error('New variant data requires review for ' + item.id);
  const gallery = typeof item.images === 'string' ? JSON.parse(item.images || '[]') : item.images;
  const images = [...new Set([item.image, ...(gallery ?? []).map(({ url }) => url), row.image].map(photograph).filter(Boolean))];
  if (!images.length) throw new Error('Missing product image for ' + item.id);
  const description = text(item.description);
  const base = safeIngredient(labelValue(description, 'Бүтээгдэхүүний үндсэн орц:', 'Бүтээгдэхүүний нэмэлт орц:'));
  const added = safeIngredient(labelValue(description, 'Бүтээгдэхүүний нэмэлт орц:', 'Хадгалалтын горим:'));
  const storage = labelValue(description, 'Хадгалалтын горим:', 'Анхаарах зүйлс:');
  const grams = number(item.name.match(/(\d+)\s*гр\b/u)?.[1] ?? item.name.match(/(\d+)\s*гр(?=\s|\/)/u)?.[1]);
  const units = number(item.name.match(/(\d+)\s*ширхэг/u)?.[1]);
  const price = item.hide_price || hide ? null : number(item.price);
  return {
    id: item.id, name: item.name, sku: text(item.sku) || null, category: item.category_id,
    categories: [...new Set([item.category_id, ...(item.category_ids ?? [])])],
    weightGrams: grams, units, price: price > 0 ? price : null,
    stock: item.has_inventory ? number(item.stock ?? row.total_stock) : null,
    enabled: item.status === 'enabled',
    images,
    grains: base, added,
    storage: storage?.match(/^Хөргүүрт 0-4 хэмд \d+ хоног хадгална\.$/u)?.[0] ?? null,
    reviewCount: number(detail.initialReviewTotal ?? item.review_count) ?? 0,
    reviews: (detail.initialReviews ?? []).flatMap((review) => {
      const rating = number(review.rating);
      const body = text(review.comment ?? review.content);
      return rating && rating <= 5 && body ? [{ rating, body }] : [];
    }),
  };
}

const [first, home, about, cart] = await Promise.all([get('/products'), get('/'), get('/about'), get('/shopping-cart')]);
const total = Number(first.totalCount);
if (!Number.isSafeInteger(total) || total < 1 || !first.products.length) throw new Error('Invalid BOZA catalog total');
const pages = Math.ceil(total / first.products.length);
const subsequent = await Promise.all(Array.from({ length: pages - 1 }, (_, index) => get('/products?page=' + (index + 2))));
const rows = [first, ...subsequent].flatMap((page) => page.products);
if (rows.length !== total || new Set(rows.map(({ id }) => id)).size !== total) throw new Error('Catalog changed during import');

const shop = home.shop;
const categories = categoryTree(first.categories);
const products = await Promise.all(rows.map((item) => product(item, shop.hide_price, categories)));
const delivery = (shop.delivery_options ?? []).map((option) => ({
  id: option.id, title: text(option.delivery_title), details: text(option.delivery_description),
  fee: number(option.delivery_price), publishedLimit: number(option.delivery_price_limit),
}));
const data = {
  source: origin,
  products,
  categories,
  photography: { about: photograph(about.page?.image), logo: photograph(shop.logo) },
  shop: {
    name: text(shop.name), address: text(shop.address), phone: text(shop.phone), email: text(shop.email),
    facebook: 'https://www.facebook.com/BozaMongolia/',
    instagram: String(shop.instagram_url ?? '').match(/https:\/\/www\.instagram\.com\/boza\.mongolia\/?/i)?.[0] ?? null,
    checkoutStatus: shop.checkout_status,
    methods: (cart.methods ?? []).map(({ provider, checkout_status }) => ({ provider, status: checkout_status })),
    paymentTerms: text(shop.payment_rule), deliveryTerms: text(shop.delivery_rule), schedule: text(shop.terms_of_service), delivery,
  },
};

await mkdir(new URL('../data/', import.meta.url), { recursive: true });
await writeFile(new URL('../data/catalog.json', import.meta.url), JSON.stringify(data, null, 2) + '\n');
process.stdout.write('Imported ' + products.length + ' products from ' + categories.length + ' merchant categories.\n');
