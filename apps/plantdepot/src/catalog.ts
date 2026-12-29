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
  availability: boolean;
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
  brand: number | null;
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
export const { categories, brands, bestsellerIds, shop, stories, about } = snapshot;
export const origin = 'https://plantdepot.mn';
export const facebook = shop.facebook;
export const phone = shop.phone;
export const email = shop.email;
export const phoneHref = (number: string): string => `tel:+976${number}`;
export const productPath = (product: Product): string => `/products/${product.category}/${product.id}`;
export const getProduct = (id: number): Product | undefined => products.find((item) => item.id === id);
export const brandName = (id: number | null): string | undefined => brands.find((brand) => brand.id === id)?.name;

const parents = new Map(categories.map(({ id, parent }) => [id, parent]));

export function inCategory(product: Product, id: number): boolean {
  return product.categories.some((category) => {
    let candidate: number | null | undefined = category;
    while (candidate != null) {
      if (candidate === id) return true;
      candidate = parents.get(candidate);
    }
    return false;
  });
}

export const populatedCategories = categories.filter(({ id }) => products.some((product) => inCategory(product, id)));

export function categoryName(product: Product): string {
  return product.categoryLabel ?? categories.find(({ id }) => id === product.category)?.name.trim() ?? 'Mandala Plant Depot';
}

const format = new Intl.NumberFormat('mn-MN', { maximumFractionDigits: 2 });
export const money = (value: number): string => `${format.format(value)} ₮`;

export function publicPrice(option: Price, clock: number): { current: number | null; original: number | null } {
  const { price, sale, start, end } = option;
  const isSale = sale !== null && sale > 0 && price !== null && sale < price &&
    (!start || Date.parse(start) <= clock) && (!end || Date.parse(end) >= clock);
  return { current: isSale ? sale : price, original: isSale ? price : null };
}

export function available(product: Product, option: Variant | Product = product): boolean {
  return product.availability && option.availability && (option.stock === null || option.stock >= product.minimum);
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

export function relatedProducts(product: Product): Product[] {
  return products.filter(({ id }) => id !== product.id).map((item) => ({
    item,
    rank: Number(product.brand !== null && product.brand === item.brand) +
      (product.category !== 0 && inCategory(item, product.category) ? 2 : 0),
  })).filter(({ rank }) => rank > 0).sort((a, b) => b.rank - a.rank).slice(0, 4).map(({ item }) => item);
}
