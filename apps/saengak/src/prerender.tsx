import { renderToString } from 'react-dom/server';
import { App } from './app';
import { collectionPath, collections, productPath, products } from './catalog';
import { articles } from './editorial';

export const collectionPages = [
  ...collections.map((item) => ({ path: collectionPath(item.slug), title: item.title })),
  ...products.map((item) => ({ path: productPath(item), title: item.name, description: item.description, image: item.images[0] })),
  ...articles.map((item) => ({ path: `/journal/${item.slug}`, title: item.title, description: item.body })),
];

export function renderPage(path: string, renderClock: number): string {
  return renderToString(<App path={path} renderClock={renderClock} />);
}