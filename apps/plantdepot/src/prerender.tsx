import { renderToString } from 'react-dom/server';
import { App } from './app';
import { brandName, origin, productPath, products, listingPrice, stockState, type Product } from './catalog';

export const collectionPages = products.map((item) => ({
  path: productPath(item), title: item.name, description: item.description, image: item.images[0], product: item,
}));

export function schema(product: Product, clock: number): string {
  const price = listingPrice(product, clock).current;
  const stock = stockState(product);
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    sku: product.sku ?? undefined,
    description: product.description || undefined,
    image: product.images,
    brand: product.brand ? { '@type': 'Brand', name: brandName(product.brand) } : undefined,
    offers: price === null ? undefined : {
      '@type': 'Offer',
      price,
      priceCurrency: 'MNT',
      url: origin + productPath(product),
      availability: stock === 'unknown' ? undefined : `https://schema.org/${stock === 'in' ? 'InStock' : 'OutOfStock'}`,
    },
  }).replaceAll('<', '\\u003c');
}

export function renderPage(path: string, renderClock: number): string {
  return renderToString(<App path={path} renderClock={renderClock} />);
}
