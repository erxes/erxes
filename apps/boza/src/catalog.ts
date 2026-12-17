import data from '../data/catalog.json';

export type Product = (typeof data.products)[number];
export const { products, categories, shop, source, photography } = data;
export const singleCategory = 20174;
export const packCategory = 20180;
export const featured = products.find(({ id }) => id === 879114) ?? products[0];
export const berry = products.find(({ id }) => id === 879111);
export const productPath = (product: Product): string => `/products/${product.category}/${product.id}`;
export const productById = (id: number): Product | undefined => products.find((item) => item.id === id);
export const inCategory = (product: Product, id: number): boolean =>
  product.categories.includes(id) || categories.some((item) => item.parent === id && product.categories.includes(item.id));
export const titleOf = (product: Product): string => product.name.split('/')[0].trim();
export const phoneHref = `tel:+976${shop.phone}`;

const format = new Intl.NumberFormat('mn-MN');
export const money = (value: number): string => `${format.format(value)} ₮`;
export const weight = (product: Product): string | null => product.weightGrams !== null ?
  `${product.weightGrams} гр${product.units && product.units > 1 ? ` × ${product.units}` : ''}` : null;

export const purchasable = (product: Product): boolean => product.enabled &&
  product.price !== null && (product.stock === null || product.stock > 0);

export function flavor(product: Product): string {
  if (product.added?.includes('Нэрс') && product.added.includes('аньс')) return 'mixed';
  if (product.added?.includes('Аньс')) return 'cranberry';
  if (product.added?.includes('Нэрс')) return 'blueberry';
  return 'classic';
}

export function description(product: Product): string {
  const berry = flavor(product);
  if (berry === 'mixed') return 'Сонгодог, нэрс, аньстай гурван амт нэг багцад.';
  if (berry === 'cranberry') return 'Аньс жимстэй үр тарианы ундаа.';
  if (berry === 'blueberry') return 'Нэрс жимстэй үр тарианы ундаа.';
  return 'Улаан буудай, хөх тариатай сонгодог ундаа.';
}
