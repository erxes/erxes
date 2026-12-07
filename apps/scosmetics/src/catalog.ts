import data from '../data/catalog.json';

export type Product = (typeof data.products)[number];
export type Variant = Product['variants'][number];
export type Offer = Product | Variant;

export interface ProductDetail {
  images: string[];
  description: string;
  specs: { label: string; value: string }[];
  extraDescription: string;
  reviews: { rating: number; body: string }[];
  reviewCount: number;
}

export const { products, categories, brands, shop, source, photography } = data;
export const productById = (id: number): Product | undefined => products.find((item) => item.id === id);
export const productPath = (product: Product): string => `/products/${product.category}/${product.id}`;
export const brandById = (id: number | null): (typeof brands)[number] | undefined => brands.find((item) => item.id === id);
export const categoryById = (id: number): (typeof categories)[number] | undefined => categories.find((item) => item.id === id);
export const phoneHref = `tel:+976${shop.phone}`;

const parents = new Map(categories.map((category) => [category.id, category.parent]));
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
export const visibleCategories = categories.filter(({ id }) => products.some((item) => inCategory(item, id)));
export const newest = products.slice().sort((a, b) => Date.parse(b.created) - Date.parse(a.created) || b.id - a.id);
export const popular = products.filter(({ verifiedOrders }) => verifiedOrders > 0)
  .sort((a, b) => b.verifiedOrders - a.verifiedOrders || b.id - a.id);

export const money = (value: number): string => new Intl.NumberFormat('mn-MN').format(value) + ' ₮';

export function offerPrice(offer: Offer, clock: number): { current: number | null; original: number | null } {
  const { price, sale, saleStart, saleEnd } = offer;
  const valid = sale !== null && sale > 0 && price !== null && sale < price &&
    (!saleStart || Date.parse(saleStart) <= clock) && (!saleEnd || Date.parse(saleEnd) >= clock);
  return { current: valid ? sale : price, original: valid ? price : null };
}

export function eligible(product: Product, option: Offer = product): boolean {
  return product.enabled && option.enabled && (option.stock === null || option.stock >= product.minimum);
}

export function displayPrice(product: Product, clock: number): ReturnType<typeof offerPrice> {
  const inStock = product.variants.filter((variant) => eligible(product, variant));
  const options = inStock.length ? inStock : product.variants;
  return options.length > 0 ? options.map((option) => offerPrice(option, clock))
    .sort((a, b) => (a.current ?? Infinity) - (b.current ?? Infinity))[0] : offerPrice(product, clock);
}

export function stockState(product: Product, selected?: Offer): 'in' | 'out' | 'unknown' {
  const options = selected ? [selected] : product.variants.length ? product.variants : [product];
  if (options.some((offer) => offer.stock !== null && eligible(product, offer))) return 'in';
  return options.some((offer) => eligible(product, offer)) ? 'unknown' : 'out';
}
export const stockLabel = { in: 'Бэлэн', out: 'Түр дууссан', unknown: 'Нөөц лавлах' } as const;

export function related(product: Product): Product[] {
  return products.filter((item) => item.id !== product.id && (product.brand === null ? inCategory(item, product.category) : item.brand === product.brand))
    .sort((first, second) => Number(eligible(second)) - Number(eligible(first))).slice(0, 4);
}

export function productLine(product: Product, option: Offer): string {
  return 'options' in option ? `${product.name.trim()} · ${option.name}` : product.name.trim();
}
export const deliveryWindow = shop.deliveryTerms.match(/\d+\s*[-–]\s*\d+\s*цаг/u)?.[0] ?? null;
