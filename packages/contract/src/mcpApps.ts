import { z } from 'zod';

export const AppSlug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,99}$/);

/** An app a member can sign in to for the assistant, such as Gmail. */
export const McpApp = z.object({ slug: AppSlug, name: z.string(), iconUrl: z.string() });

export const CatalogApp = McpApp.extend({ category: z.string() });

export type CatalogApp = z.infer<typeof CatalogApp>;

/** The most apps core lists: two and a half times what One connects today. */
export const CATALOG_MAX = 3000;

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** The apps whose name or slug has `query`, those that start with it first. */
export const matchingApps = <App extends Pick<CatalogApp, 'slug' | 'name'>>(
  apps: App[],
  query: string,
) => {
  const wanted = plain(query);
  const starts = apps.filter(({ name }) => plain(name).startsWith(wanted));

  const has = apps.filter(
    (app) =>
      !starts.includes(app) && [app.name, app.slug].some((text) => plain(text).includes(wanted)),
  );

  return [...starts, ...has];
};
