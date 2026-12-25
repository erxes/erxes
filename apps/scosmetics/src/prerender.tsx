import { renderToString } from 'react-dom/server';
import { App } from './app';
import { brandById, brands, displayPrice, productPath, products, source, stockState, visibleCategories, type Product, type ProductDetail } from './catalog';
import productDetails from '../data/details.json';

const details: Readonly<Record<string, ProductDetail>> = productDetails;

export const collectionPages = [
  ...products.map((item) => ({
    path: productPath(item), title: item.name, description: details[item.id]?.description, image: item.image,
    product: item, detail: details[item.id],
  })),
  ...visibleCategories.map(({ id, name }) => ({ path: `/products/${id}`, title: name })),
  ...brands.map(({ id, name, image }) => ({ path: `/brands/${id}`, title: name, image })),
];

export function safeJson(value: unknown): string {
  return JSON.stringify(value).replaceAll('<', '\\u003c');
}

export function schema(product: Product, clock: number): string {
  const price = displayPrice(product, clock).current;
  const stock = stockState(product);
  const brand = brandById(product.brand);
  return safeJson({
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    sku: product.sku ?? undefined,
    description: details[product.id]?.description || undefined,
    image: details[product.id]?.images,
    brand: brand ? { '@type': 'Brand', name: brand.name } : undefined,
    offers: price === null ? undefined : {
      '@type': 'Offer',
      price,
      priceCurrency: 'MNT',
      url: source + productPath(product),
      availability: stock === 'unknown' ? undefined : `https://schema.org/${stock === 'in' ? 'InStock' : 'OutOfStock'}`,
    },
  });
}

export function renderPage(path: string, clock: number, detail?: ProductDetail): string {
  return renderToString(<App path={path} clock={clock} detail={detail} />);
}
