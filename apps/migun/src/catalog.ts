import snapshot from '../data/catalog.json';

export interface Price {
  price: number | null;
  sourcePrice: number | null;
  sale: number | null;
  start: string | null;
  end: string | null;
}

type Option = { title: string; value: string };

export interface Variant extends Price {
  id: number;
  name: string;
  sku: string | null;
  stock: number | null;
  image: string | null;
  options: Option[];
}

export interface Product extends Price {
  id: number;
  category: number;
  categories: number[];
  categoryLabel: string | null;
  name: string;
  size: string | null;
  sku: string | null;
  stock: number | null;
  availability: boolean;
  minimum: number;
  created: string;
  featured: boolean;
  variants: Variant[];
  optionGroups: { title: string; values: string[] }[];
  images: string[];
  description: string;
  specs: { label: string; value: string }[];
  video: string | null;
}

export const products: Product[] = snapshot.products;
export const { categories, bestsellerIds, shop, stories, about } = snapshot;
export const origin = 'https://migun.mn';
export const facebook = shop.facebook;
export const phone = shop.phone;
export const email = shop.email;
export const phoneHref = (number: string): string => `tel:+976${number}`;
export const productPath = (product: Product): string => `/products/${product.category}/${product.id}`;
export const getProduct = (id: number): Product | undefined => products.find((item) => item.id === id);

const parents = new Map(categories.map(({ id, parent }) => [id, parent]));
const legacy = new Map([[241295, 344144], [241298, 344145], [241302, 344145], [241299, 344146],
  [250985, 344143], [250986, 344554], [252220, 344159]]);

export function inCategory(product: Product, id: number): boolean {
  return product.categories.some((category) => {
    let candidate: number | null | undefined = legacy.get(category) ?? category;
    while (candidate != null) {
      if (candidate === id || category === id) return true;
      candidate = parents.get(candidate);
    }
    return false;
  });
}

export const populatedCategories = categories.filter(({ id }) => products.some((product) => inCategory(product, id)));
export const sport = 344139;
export const uniform = 344140;

export function categoryName(product: Product): string {
  return product.categoryLabel ?? categories.find(({ id }) => id === (legacy.get(product.category) ?? product.category))?.name.trim() ?? 'MIGUN';
}

const sizeOrder = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
const standardSizes = ['S', 'M', 'L', 'XL', 'XXL'];
export const isSize = (title: string): boolean => /размер|хэмжээ|size/i.test(title);
export const isColor = (title: string): boolean => /өнгө|colou?r/i.test(title);

export function sizes(product: Product): string[] {
  const values = product.optionGroups.filter(({ title }) => isSize(title)).flatMap(({ values }) => values);
  if (values.length) return [...new Set(values)];
  return /(?:хэмжээ|размер)\s*:\s*(?:стандарт\s+)?S\s*[–—-]\s*XXL/iu.test(product.description) ? standardSizes : [];
}

export function colors(product: Product): string[] {
  return [...new Set(product.optionGroups.filter(({ title }) => isColor(title)).flatMap(({ values }) => values))];
}

export const catalogSizes = [...new Set(products.flatMap(sizes))].sort((a, b) => sizeOrder.indexOf(a) - sizeOrder.indexOf(b));
export const catalogColors = [...new Set(products.flatMap(colors))].sort();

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

export function quotePath(product: Product, quantity: number, size?: string, variant?: Variant): string {
  const params = new URLSearchParams({ product: String(product.id), quantity: String(quantity) });
  if (size) params.set('size', size);
  if (variant) params.set('variant', String(variant.id));
  return `/custom-teamwear?${params}`;
}

export function relatedProducts(product: Product): Product[] {
  const group = legacy.get(product.category) ?? product.category;
  return products.filter(({ id }) => id !== product.id).map((item) => ({
    item, rank: group !== 0 && inCategory(item, group) ? 2 : 0,
  })).filter(({ rank }) => rank > 0).sort((a, b) => b.rank - a.rank).slice(0, 4).map(({ item }) => item);
}