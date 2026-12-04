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
export const { categories, bestsellerIds, stories, about, shop } = snapshot;
interface DeliveryOption {
  id: number;
  title: string;
  details: string;
  fee: number | null;
  threshold: number | null;
}

export const deliveryOptions: DeliveryOption[] = shop.delivery;
export const origin = 'https://portmeirion.mn';
export const facebook = shop.facebook;
export const phone = shop.phone;
export const email = shop.email;
export const locations = [
  { title: 'Shangri-La Mall', address: 'Шангри-Ла худалдааны төв, 2 давхар.', phone: '75008899-5', hours: '10:00–21:00', map: 'Shangri-La Mall Ulaanbaatar' },
  { title: 'KH Apartment', address: 'Хан-Уул дүүрэг, Энхтайвны гүүрний зүүн талд, KH Apartment, 1 давхар.', phone: '75008899-4', hours: null, map: 'KH Apartment Ulaanbaatar' },
] as const;
export const phoneHref = (number: string): string => `tel:+976${number.replace('-', ',')}`;

interface CollectionDetails {
  slug: string;
  title: string;
  categoryIds: number[];
  image?: string;
  accent: string;
  description: string;
}

const signatureCollections: CollectionDetails[] = [
  { slug: 'botanic-garden', title: 'Botanic Garden', categoryIds: [8191], image: '/media/botanic-mobile.webp', accent: 'botanical', description: 'Цэцэг, навчны хээтэй ширээний шаазан.' },
  { slug: 'blue-italian', title: 'Blue Italian', categoryIds: [8190], image: '/media/blue.webp', accent: 'cobalt', description: 'Кобальт цэнхэр дүрслэлтэй Spode шаазан.' },
  { slug: 'minerals', title: 'Minerals', categoryIds: [350086], image: '/media/minerals.webp', accent: 'rose', description: 'Эрдсийн өнгөнөөс сэдэвлэсэн аяга, таваг.' },
  { slug: 'green-italian', title: 'Green Italian', categoryIds: [348327], image: '/media/green.webp', accent: 'botanical', description: 'Spode-ийн Italian хээ ногоон өнгөөр.' },
  { slug: 'sara-miller', title: 'Sara Miller', categoryIds: [8189], image: '/media/sara.webp', accent: 'rose', description: 'Өнгөлөг хээтэй цайны хэрэглэл, бэлэг.' },
  { slug: 'sophie-conran', title: 'Sophie Conran', categoryIds: [37328], image: '/media/sophie.webp', accent: 'ivory', description: 'Долгиолог гадаргуутай цагаан шаазан.' },
  { slug: 'wrendale', title: 'Wrendale', categoryIds: [9470, 9472, 9473, 161740], image: '/media/wrendale.webp', accent: 'botanical', description: 'Амьтдын дүрслэлтэй аяга, гэрийн эдлэл.' },
  { slug: 'botanic-garden-roses', title: 'Botanic Garden Roses', categoryIds: [38219], accent: 'rose', description: 'Сарнайн хээтэй аяга, таваг.' },
  { slug: 'exotic-botanic-garden', title: 'Exotic Botanic Garden', categoryIds: [38220], accent: 'botanical', description: 'Чамин ургамлын дүрслэлтэй шаазан.' },
  { slug: 'serendipity', title: 'Serendipity', categoryIds: [8185], accent: 'ivory', description: 'Цай болон хоолны ширээний цуглуулга.' },
  { slug: 'spode', title: 'Spode', categoryIds: [8190, 348327, 157354], image: '/media/blue.webp', accent: 'cobalt', description: 'Blue Italian, Green Italian болон титэм өргөх ёслолын цуглуулгууд.' },
  { slug: 'pimpernel', title: 'Pimpernel', categoryIds: [8194, 9390, 9467], accent: 'cobalt', description: 'Аяга, тавагны суурь, поднос, ширээний даавуун эдлэл.' },
  { slug: 'wax-lyrical', title: 'Wax Lyrical', categoryIds: [36752], accent: 'botanical', description: 'Лаа, үнэртүүлэгч, өрөөний мист.' },
  { slug: 'nambe', title: 'Nambé', categoryIds: [109030], accent: 'ivory', description: 'Гэрэл зургийн жааз.' },
];

const covered = new Set(signatureCollections.flatMap(({ categoryIds }) => categoryIds));
export const collections: CollectionDetails[] = [
  ...signatureCollections,
  ...categories.filter(({ id, parent }) => parent === null && !covered.has(id)).map(({ id, name, image }) => ({
    slug: String(id), title: name.trim(), categoryIds: [id], image: image ?? undefined, accent: 'ivory', description: '',
  })),
];

const ancestors = new Map(categories.map(({ id, parent }) => [id, parent]));
const categoryLabels = new Map(categories.map(({ id, name }) => [id, name.trim()]));

export function inCategory(product: Product, id: number): boolean {
  return product.categories.some((category) => {
    let candidate: number | null | undefined = category;
    while (candidate != null) {
      if (candidate === id) return true;
      candidate = ancestors.get(candidate);
    }
    return false;
  });
}

export function inCollection(product: Product, collection: CollectionDetails): boolean {
  return collection.categoryIds.some((id) => inCategory(product, id));
}

export const collectionProducts = (collection: CollectionDetails): Product[] => products.filter((p) => inCollection(p, collection));
export const productCollection = (product: Product): CollectionDetails | undefined => collections.find((collection) => inCollection(product, collection));
export const productPath = (product: Product): string => `/products/${product.category}/${product.id}`;
export const collectionPath = (slug: string): string => `/collections/${slug}`;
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

export const productTypes = [
  { id: 'dinnerware', name: 'Dinnerware', match: /dinner set|dinnerware|place setting|dinner service|piece dinner|хоолны иж бүрдэл/i },
  { id: 'plates', name: 'Plates', match: /\bplates?\b|\bsaucers?\b|таваг/i },
  { id: 'bowls', name: 'Bowls', match: /\bbowls?\b|ramekin|хоолны аяга/i },
  { id: 'mugs', name: 'Mugs & Cups', match: /\bmugs?\b|\bcups?\b|аяга.*mug|coffee cup/i },
  { id: 'tea', name: 'Teapots & Tea Sets', match: /tea\s*pot|tea set|tea for one|hot beverage pot|цайны гүц|цайны сэт/i },
  { id: 'serve', name: 'Serving Pieces', match: /serving|serveware|platter|tray|boards?|cake stand|\bjugs?\b|cutlery|гампанз|ширээний хэрэг|cookware/i },
  { id: 'glass', name: 'Glassware', match: /\bglass(?:es|ware)?\b|goblet|tumbler|champagne flute|шилэн/i },
  { id: 'fragrance', name: 'Home Fragrance', match: /candle|diffuser|room spray|fragrance|үнэртүүлэгч|лаа/i },
  { id: 'decor', name: 'Decorative Items', match: /home decor|vase|frame|clock|figurine|ornament|цэцгийн сав|жааз|гэр чимэглэл/i },
  { id: 'gifts', name: 'Gifts', match: /\bgift|бэлэг|christmas|anniversary/i },
  { id: 'mats', name: 'Placemats & Coasters', match: /placemat|coaster|tablemat|тавагны суурь|аяга тавагны суурь/i },
] as const;

export type ProductType = (typeof productTypes)[number]['id'];

export function matchesType(product: Product, id: string): boolean {
  const type = productTypes.find((row) => row.id === id);
  if (!type) return false;
  if (type.id === 'fragrance' && inCategory(product, 36752)) return true;
  const tags = product.categories.map((category) => categoryLabels.get(category) ?? '').join(' ');
  const name = product.name.replaceAll('_', ' ');
  if (type.match.test(name)) return true;
  return !productTypes.some((entry) => entry.match.test(name)) && type.match.test(tags);
}

export const lifestyles = [
  { slug: 'dining', title: 'The Art of Dining', image: '/media/botanic-mobile.webp', copy: 'Таваг, аяганы хээгээр ширээгээ өөрийнхөөрөө бүрдүүлээрэй.', types: ['dinnerware', 'plates', 'bowls'] },
  { slug: 'afternoon-tea', title: 'Afternoon Tea', image: '/media/oven.webp', copy: 'Цайны гүц, аяга, бялууны тавагтай тухтай үдэш.', types: ['tea', 'mugs', 'serve'] },
  { slug: 'mornings', title: 'Beautiful Mornings', image: '/media/minerals.webp', copy: 'Өглөөний кофены аяга, хөнгөн зуушны таваг.', types: ['mugs', 'bowls'] },
  { slug: 'entertaining', title: 'Elegant Entertaining', image: '/media/green.webp', copy: 'Зочны ширээний таваг, поднос, хундага.', types: ['serve', 'glass', 'mats'] },
  { slug: 'gifting', title: 'Thoughtful Gifting', image: '/media/sara.webp', copy: 'Дотнын хүндээ зориулж хээ, хэрэглээ, төсвөөр сонгоорой.', types: ['gifts', 'mugs', 'decor'] },
  { slug: 'home', title: 'Home Fragrance & Details', image: '/media/sophie.webp', copy: 'Гэрийн үнэртүүлэгч, лаа болон чимэглэл.', types: ['fragrance', 'decor'] },
] as const;
export type Lifestyle = (typeof lifestyles)[number];

export const newest = [...products].sort((a, b) => Date.parse(b.created) - Date.parse(a.created) || b.id - a.id);
export const popular = products.filter(({ id }) => bestsellerIds.includes(id))
  .sort((a, b) => bestsellerIds.indexOf(a.id) - bestsellerIds.indexOf(b.id));
export const featured = products.filter((product) => product.featured);
export const isNew = (product: Product, clock: number): boolean => {
  const elapsed = clock - Date.parse(product.created);
  return elapsed >= 0 && elapsed <= 30 * 24 * 60 * 60 * 1000;
};

export function relatedProducts(product: Product): Product[] {
  const collection = productCollection(product);
  return products.filter(({ id }) => id !== product.id).map((item) => ({
    item,
    rank: (item.categories.some((category) => product.categories.includes(category)) ? 4 : 0) +
      (collection && inCollection(item, collection) ? 2 : 0),
  })).filter(({ rank }) => rank > 0).sort((a, b) => b.rank - a.rank).slice(0, 4).map(({ item }) => item);
}