import { renderToString } from 'react-dom/server';
import { App } from './app';
import { productPath, products, stories } from './catalog';

export const collectionPages = [
  ...products.map((item) => ({ path: productPath(item), title: item.name, description: item.description, image: item.images[0] })),
  ...stories.map((item) => ({ path: `/posts/${item.id}`, title: item.title, description: item.body, image: item.image })),
];

export function renderPage(path: string, renderClock: number): string {
  return renderToString(<App path={path} renderClock={renderClock} />);
}