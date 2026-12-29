import { renderToString } from 'react-dom/server';
import { App } from './app';
import { description, productPath, products, purchasable, source, type Product } from './catalog';

export const collectionPages = products.map((item) => ({
  path: productPath(item), title: item.name, description: description(item), image: item.images[0], product: item,
}));

export function schema(product: Product): string {
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    sku: product.sku ?? undefined,
    description: description(product),
    image: product.images,
    brand: { '@type': 'Brand', name: 'БОЗА' },
    offers: product.price === null ? undefined : {
      '@type': 'Offer',
      price: product.price,
      priceCurrency: 'MNT',
      url: source + productPath(product),
      availability: product.stock === null ? undefined : `https://schema.org/${purchasable(product) ? 'InStock' : 'OutOfStock'}`,
    },
  }).replaceAll('<', '\\u003c');
}

export function renderPage(path: string): string {
  return renderToString(<App path={path} />);
}
