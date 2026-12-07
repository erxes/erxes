import snapshot from '../data/catalog.json';

export interface Price {
  price: number | null;
  sale: number | null;
  start: string | null;
  end: string | null;
}

export interface Variant extends Price {
  id: number;
  name: string;
  stock: number | null;
  image: string | null;
}

export interface Product extends Price {
  id: number;
  category: number;
  categories: number[];
  name: string;
  size: string | null;
  sku: string | null;
  stock: number | null;
  availability: boolean;
  minimum: number;
  created: string;
  featured: boolean;
  variants: Variant[];
  images: string[];
  description: string;
  specs: { label: string; value: string }[];
  video: string | null;
}

export const products: Product[] = snapshot.products;
export const { categories, bestsellerIds, shop } = snapshot;
export const origin = 'https://saengak.mn';
export const facebook = shop.facebook;
export const phone = shop.phone;
export const email = shop.email;
export const phoneHref = (number: string): string => `tel:+976${number}`;

export const collections = [
  { slug: 'feminine-care', title: 'Feminine Care', ids: [577536, 577535, 577534, 577532, 578246, 577533, 952440], image: '/media/campaign3.webp', tone: 'forest' },
  { slug: 'luena', title: 'Luena Organic Cotton', ids: [762520, 762519, 952435], image: null, tone: 'sage' },
  { slug: 'skin-body', title: 'Skin & Body Care', ids: [993313, 577536, 577534, 577532, 578246], image: '/media/campaign2.webp', tone: 'sand' },
  { slug: 'pdrn', title: 'PDRN Collection', ids: [952440], image: null, tone: 'plum' },
  { slug: 'daily-comfort', title: 'Daily Comfort', ids: [952435, 762519, 577535, 578246], image: '/media/campaign4.webp', tone: 'rose' },
  { slug: 'mists', title: 'Mists & Refreshing Care', ids: [577533, 952440], image: null, tone: 'ivory' },
] as const;
export type Collection = (typeof collections)[number];

export const newest = [...products].sort((a, b) => Date.parse(b.created) - Date.parse(a.created) || b.id - a.id);
export const popular = products.filter(({ id }) => bestsellerIds.includes(id))
  .sort((a, b) => bestsellerIds.indexOf(a.id) - bestsellerIds.indexOf(b.id));
export const signatureIds = [952440, 762519, 577532, 577536];
export const signature = signatureIds.flatMap((id) => products.filter((p) => p.id === id));
export const productPath = (product: Product): string => `/products/${product.category}/${product.id}`;
export const collectionPath = (slug: string): string => `/collections/${slug}`;
export const getProduct = (id: number): Product | undefined => products.find((item) => item.id === id);
export const inCollection = (product: Product, collection: Collection): boolean => collection.ids.some((id) => id === product.id);
export const productCollection = (product: Product): Collection | undefined =>
  collections.find((collection) => ['luena', 'pdrn', 'mists'].includes(collection.slug) && inCollection(product, collection))
  ?? collections.find((collection) => inCollection(product, collection));

const format = new Intl.NumberFormat('mn-MN', { maximumFractionDigits: 2 });
export const money = (value: number): string => `${format.format(value)} ₮`;

export function publicPrice(option: Price, clock: number): { current: number | null; original: number | null } {
  const { price, sale, start, end } = option;
  const isSale = sale !== null && sale > 0 && price !== null && sale < price &&
    (!start || Date.parse(start) <= clock) && (!end || Date.parse(end) >= clock);
  return { current: isSale ? sale : price, original: isSale ? price : null };
}

export function available(product: Product, option: Variant | Product = product): boolean {
  return product.availability && (option.stock === null || option.stock >= product.minimum);
}

export function stockState(product: Product): 'in' | 'out' | 'unknown' {
  const options = product.variants.length ? product.variants : [product];
  if (options.some((option) => option.stock !== null && available(product, option))) return 'in';
  return options.some((option) => available(product, option)) ? 'unknown' : 'out';
}

export function listingPrice(product: Product, clock: number): ReturnType<typeof publicPrice> {
  const offered = product.variants.filter((option) => available(product, option));
  const options = offered.length ? offered : product.variants;
  return options.length > 0 ? options.map((option) => publicPrice(option, clock))
    .sort((a, b) => (a.current ?? Infinity) - (b.current ?? Infinity))[0] : publicPrice(product, clock);
}

export const stockLabel = { in: 'Бэлэн', out: 'Түр дууссан', unknown: 'Нөөц лавлах' } as const;

export function isNew(product: Product, clock: number): boolean {
  const elapsed = clock - Date.parse(product.created);
  return elapsed >= 0 && elapsed <= 30 * 24 * 60 * 60 * 1000;
}

export function relatedProducts(product: Product): Product[] {
  return products.filter(({ id }) => id !== product.id).map((item) => ({
    item,
    rank: collections.filter((collection) => inCollection(product, collection) && inCollection(item, collection)).length,
  })).filter(({ rank }) => rank > 0).sort((a, b) => b.rank - a.rank).slice(0, 4).map(({ item }) => item);
}