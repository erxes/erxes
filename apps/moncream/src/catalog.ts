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
  images: string[];
  description: string;
  specs: { label: string; value: string }[];
  video: string | null;
}

export const products: Product[] = snapshot.products;
export const { categories, bestsellerIds, shop, stories, about } = snapshot;
export const origin = 'https://moncream.mn';
export const facebook = shop.facebook;
export const phone = shop.phone;
export const email = shop.email;
export const phoneHref = (number: string): string => `tel:+976${number}`;

interface Brand {
  id: number;
  slug: string;
  title: string;
  short: string;
  description: string;
  tone: string;
  image?: string;
  logo: string | null;
}

const brandArt = [
  { id: 8251, slug: 'khalgai', short: 'Халгай', description: 'Шампунь, ангижруулагч, маск болон багц арчилгаагаа сонгоорой.', tone: 'botanical', image: '/media/brand-khalgai.webp' },
  { id: 8252, slug: 'maalai-mooloi', short: 'Маалай & Моолой', description: 'Хүүхдийн шүдний оо, саван, шампунь болон өдөр тутмын арчилгааны багц.', tone: 'pastel', image: '/media/brand-maalai.webp' },
  { id: 8255, slug: 'dr-una', short: 'Доктор Уна', description: 'Гар, амны хөндий, бие болон гэр ахуйн өдөр тутмын хэрэглээ.', tone: 'fresh', image: '/media/brand-una.webp' },
  { id: 11479, slug: 'go-healthy', short: 'GO HEALTHY', description: 'GO HEALTHY хөнгөн зуушны цуглуулга.', tone: 'grain' },
  { id: 8254, slug: 'khalgai-clinic', short: 'Халгай Клиник Салон', description: 'Монкремийн үс арчилгааны салон.', tone: 'clinic' },
] as const;

export const brands: Brand[] = [
  ...brandArt.flatMap((entry) => {
    const source = snapshot.brands.find(({ id }) => entry.id === id);
    return source ? [{ ...entry, title: source.name.trim(), logo: source.image }] : [];
  }),
  ...snapshot.brands.filter(({ id }) => !brandArt.some((entry) => entry.id === id)).map((item) => ({
    id: item.id, slug: String(item.id), title: item.name, short: item.name, description: '', tone: 'clinic', logo: item.image,
  })),
];

const legacyBrands = new Map([[4727, 8251], [4728, 8252], [4729, 8255]]);
const documentedGroups = new Map([[997779, 11479], [401709, 8251], [401663, 8252]]);
export function productBrand(product: Product): Brand | undefined {
  const id = product.brand === null ? documentedGroups.get(product.id) : (legacyBrands.get(product.brand) ?? product.brand);
  return brands.find((brand) => brand.id === id);
}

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

export const isBundle = (p: Product): boolean => p.categories.some((id) => id === 257592 || id === 280024) || /багц|комбо|хос арчилгаа/iu.test(p.name);
export const bundleProducts = products.filter(isBundle);
export const brandPath = (slug: string): string => `/brands/${slug}`;
export const productPath = (product: Product): string => `/products/${product.category}/${product.id}`;
export const getProduct = (id: number): Product | undefined => products.find((item) => item.id === id);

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

export function relatedProducts(product: Product): Product[] {
  const group = productBrand(product);
  return products.filter(({ id }) => id !== product.id).map((item) => ({
    item,
    rank: (group && productBrand(item)?.id === group.id ? 4 : 0) +
      (item.categories.some((id) => product.categories.includes(id)) ? 2 : 0),
  })).filter(({ rank }) => rank > 0).sort((a, b) => b.rank - a.rank).slice(0, 4).map(({ item }) => item);
}