import { renderToString } from 'react-dom/server';
import { App } from './app';
import { collectionPath, collections, lifestyles, productPath, products, stories } from './catalog';
import { guides } from './editorial';

export const collectionPages = [
  ...collections.map((item) => ({ path: collectionPath(item.slug), title: item.title, description: item.description })),
  ...lifestyles.map((item) => ({ path: `/lifestyle/${item.slug}`, title: item.title, description: item.copy })),
  ...products.map((item) => ({ path: productPath(item), title: item.name, description: item.description, image: item.images[0] })),
  ...stories.map((item) => ({ path: `/posts/${item.id}`, title: item.title, description: item.body, image: item.image })),
  ...guides.map((item) => ({ path: `/journal/${item.slug}`, title: item.title, description: item.text })),
];

export function renderPage(path: string, renderClock: number): string {
  return renderToString(<App path={path} renderClock={renderClock} />);
}