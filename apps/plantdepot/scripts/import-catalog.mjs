import { mkdir, writeFile } from 'node:fs/promises';

const origin = 'https://plantdepot.mn';
const tenant = 6262;

async function page(path) {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const response = await fetch(origin + path, { signal: AbortSignal.timeout(20000) });
      if (!response.ok) throw new Error(`${response.status} ${path}`);
      const html = await response.text();
      const raw = html.match(/<script id="__NEXT_DATA__"[^>]*>([^<]+)<\/script>/)?.[1];
      if (!raw) throw new Error(`Storefront data missing from ${path}`);
      const props = JSON.parse(raw).props.pageProps;
      if (props.shop?.id !== tenant) throw new Error(`Unexpected store at ${path}`);
      return { html, props };
    } catch (error) {
      if (attempt === 3) throw error;
      await new Promise((resolve) => setTimeout(resolve, 450 * (attempt + 1)));
    }
  }
}

function plain(value) {
  return String(value ?? '').replace(/<\/(?:p|li|div|h[1-6]|tr)>|<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:td|th)>/gi, '  ').replace(/<[^>]*>/g, '')
    .replace(/&(amp|quot|apos|nbsp|lt|gt|#39);/g, (entity) => ({
      '&amp;': '&', '&quot;': '"', '&apos;': "'", '&nbsp;': ' ', '&lt;': '<', '&gt;': '>', '&#39;': "'",
    })[entity]).replace(/\n(?:[ \t]*\n){2,}/g, '\n\n').trim();
}

function url(value, hosts) {
  try {
    const candidate = new URL(value);
    return candidate.protocol === 'https:' && hosts.includes(candidate.hostname) ? candidate.href : null;
  } catch {
    return null;
  }
}
const photo = (value) => url(value, ['cdn.zochil.shop']);

function amount(value) {
  const numeric = Number(value);
  return value == null || value === '' || !Number.isFinite(numeric) || numeric < 0 ? null : numeric;
}

function pictures(raw, main, body, originalThumb) {
  const list = typeof raw === 'string' ? JSON.parse(raw || '[]') : raw;
  const embedded = [...(body ?? '').matchAll(/<img[^>]+src=["']([^"']+)["']/gi)].map(([, image]) => image);
  return [...new Set([main, ...(list ?? []).map((image) => typeof image === 'string' ? image : image.url), originalThumb, ...embedded].map(photo).filter(Boolean))];
}

function prices(item, hide) {
  const sourcePrice = hide ? null : amount(item.price);
  const price = sourcePrice !== null && sourcePrice > 0 ? sourcePrice : null;
  return {
    price, sourcePrice,
    sale: hide ? null : amount(item.sale_price),
    start: item.sale_start_at ?? null,
    end: item.sale_expire_at ?? null,
  };
}

function categories(rows, parent = null) {
  return rows.flatMap((item) => [{ id: item.id, name: item.name, parent, image: photo(item.image) }, ...categories(item.children ?? [], item.id)]);
}

async function batches(rows, get) {
  const output = [];
  for (let start = 0; start < rows.length; start += 14) {
    output.push(...await Promise.all(rows.slice(start, start + 14).map(get)));
  }
  return output;
}

const [{ props: first }, { props: checkout }, { props: about }, { props: posts }, { props: faq }, { props: salePage }] = await Promise.all([
  page('/products?sort_field=id&sort_direction=desc'), page('/checkout'), page('/about'), page('/posts'), page('/faq'), page('/saled-products'),
]);
const total = Number(first.totalCount);
const pageCount = Math.ceil(total / first.products.length);
if (!Number.isInteger(pageCount) || pageCount < 1 || pageCount > 100) throw new Error('Invalid catalog pagination');
const rest = await batches(Array.from({ length: pageCount - 1 }, (_, index) => index + 2), async (index) => (await page(`/products?sort_field=id&sort_direction=desc&page=${index}`)).props);
const rows = [first, ...rest].flatMap((entry) => entry.products);
if (rows.length !== total || new Set(rows.map(({ id }) => id)).size !== total) {
  throw new Error('Catalog changed during import. Retry the import.');
}
const { shop } = first;

function specifications(values) {
  const list = Array.isArray(values) ? values : [];
  return list.flatMap((field) => {
    const label = plain(field.name ?? field.title ?? field.key ?? field.label);
    const value = typeof field.value === 'number' || typeof field.value === 'string' ? plain(field.value) : '';
    return label && value ? [{ label, value }] : [];
  });
}

const [products, stories] = await Promise.all([
  batches(rows, async (row) => {
    const category = row.category_id ?? 0;
    const { props: { product, category: detailCategory } } = await page(`/products/${category}/${row.id}`);
    if (product?.brand_id != null && row.brand_id != null && product.brand_id !== row.brand_id) throw new Error(`Brand mismatch for ${row.id}`);
    if (product?.id !== row.id) throw new Error(`Incorrect detail page for ${row.id}`);
    const hide = Boolean(product.hide_price || shop.hide_price);
    const variants = product.variants.map((option) => ({
      id: option.id, availability: option.status === 'enabled',
      options: (option.options ?? []).map(({ title, value }) => ({ title: plain(title), value: plain(value) })),
      sku: plain(option.sku) || null,
      name: option.name || (option.options ?? []).map(({ value }) => value).join(' · '),
      ...prices(option, hide),
      stock: option.has_inventory ? amount(option.total_stock ?? option.stock ?? product.inventories?.find((row) => row.variant_id === option.id && row.status === 'enabled')?.stock) : null,
      image: photo(option.image),
    }));
    if (row.all_options?.length && !variants.length) console.warn(`Missing options for ${row.id}`);
    const name = product.name;
    return {
      id: row.id, category, categories: [...new Set([category, ...(row.category_ids ?? []), ...(product.category_ids ?? [])])],
      name, brand: product.brand_id ?? row.brand_id ?? null,
      categoryLabel: plain(detailCategory?.name) || null,
      optionGroups: (product.all_options?.length ? product.all_options : row.all_options ?? []).map(({ title, values }) => ({ title: plain(title), values: values.map(plain).filter(Boolean) })),
      size: name.match(/\d+(?:[.,]\d+)?\s*(?:cm|mm|ml|inch|fl\.\s*oz|L|см|мм|мл|л)(?![\p{L}])/iu)?.[0] ?? null,
      ...prices(product, hide),
      stock: product.has_inventory ? amount(row.total_stock ?? product.total_stock ?? product.stock) : null,
      availability: product.status === 'enabled',
      minimum: Math.max(1, Number(product.cart_min_limit) || 1), created: product.created_at,
      featured: Boolean(product.featured), sku: plain(product.sku ?? product.main_sku) || null, variants,
      images: pictures(product.images, product.image, product.description, row.image),
      description: plain(product.description) || plain(product.short_description),
      specs: [...specifications(product.specs), ...specifications(product.attributes), ...specifications(product.extra_options)],
      video: url(product.product_video_url || product.video_url, ['youtube.com', 'www.youtube.com', 'youtu.be']),
    };
  }),
  batches(posts.posts, async ({ id }) => {
    const { props: { post }, html } = await page(`/posts/${id}`);
    if (post?.id !== id) throw new Error(`Incorrect article for ${id}`);
    const video = [...html.matchAll(/https:\/\/(?:www\.)?youtube(?:-nocookie)?\.com\/embed\/[\w-]{11}/g)][0]?.[0] ?? null;
    return { id, title: plain(post.title), image: photo(post.image), body: plain(post.body), video };
  }),
]);

const policy = (value) => {
  const text = plain(value);
  return /[\p{L}\p{N}]/u.test(text) ? text : null;
};
const sourceCategories = categories(first.categories);
for (const item of products) {
  if (item.categoryLabel && !sourceCategories.some(({ id }) => id === item.category)) {
    sourceCategories.push({ id: item.category, name: item.categoryLabel, parent: null, image: null });
  }
}
const data = {
  importedAt: new Date().toISOString(),
  products, categories: sourceCategories,
  brands: first.brands.map(({ id, name, image }) => ({ id, name, image: photo(image) })),
  bestsellerIds: first.bestsellerIds.map(Number),
  saleCount: Number(salePage.totalCount),
  stories, about: { body: plain(about.page?.body), image: photo(about.page?.image), video: url(about.page?.body?.match(/https:\/\/youtu\.be\/[\w-]{11}/)?.[0], ['youtu.be']) },
  faq: (faq.items ?? []).map(({ id, question, answer }) => ({ id, question: plain(question), answer: plain(answer) })),
  shop: {
    logo: photo(shop.logo), description: plain(shop.description), phone: plain(shop.phone), email: plain(shop.email), address: plain(shop.address),
    instagram: url(shop.instagram_url, ['instagram.com', 'www.instagram.com'])?.split('?')[0] ?? null,
    youtube: url(shop.youtube_url, ['youtube.com', 'www.youtube.com']),
    facebook: 'https://www.facebook.com/Mandala.plantdepot.mn',
    deliveryPolicy: policy(shop.delivery_rule), paymentPolicy: policy(shop.payment_rule), returnPolicy: policy(shop.terms_of_service),
    checkout: shop.checkout_status ?? null, pickup: shop.pickup_enabled === true || shop.pickup_enabled === '1',
    methods: (checkout.methods ?? []).map(({ provider, checkout_status }) => ({ provider, status: checkout_status })),
    delivery: (shop.delivery_options ?? []).map((option) => ({
      id: option.id, availability: option.status === 'enabled', title: plain(option.delivery_title), details: plain(option.delivery_description),
      fee: amount(option.delivery_price), threshold: amount(option.delivery_price_limit),
    })),
  },
};

await mkdir(new URL('../data/', import.meta.url), { recursive: true });
await writeFile(new URL('../data/catalog.json', import.meta.url), JSON.stringify(data, null, 2) + '\n');
console.log(`Imported ${products.length} catalog products, ${data.categories.length} categories and ${stories.length} merchant articles.`);