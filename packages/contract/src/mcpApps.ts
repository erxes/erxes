import { APP_FIELD_TYPES } from '@erxes/core-db/integrationEnums';
import { z } from 'zod';
import { Id } from './common';
import { IntegrationScope } from './values';

export const AppSlug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,99}$/);

/** An app a member can sign in to for the assistant, such as Gmail. */
export const McpApp = z.object({ slug: AppSlug, name: z.string(), iconUrl: z.string() });

export const CatalogApp = McpApp.extend({ category: z.string() });

export type CatalogApp = z.infer<typeof CatalogApp>;

/** The most apps core lists: two and a half times what can connect today. */
export const CATALOG_MAX = 3000;

/** One question an app asks before it connects, such as its API key or the account's subdomain. */
export const AppFormField = z.object({
  name: z.string(),
  type: z.enum(APP_FIELD_TYPES),
  label: z.string(),
  placeholder: z.string(),
  options: z.array(z.object({ value: z.string(), label: z.string() })),
  optional: z.boolean(),
});

export type AppFormField = z.infer<typeof AppFormField>;

export const AppFormValues = z.record(
  z.string(),
  z.union([z.string().max(20_000), z.number(), z.boolean()]),
);

export type AppFormValues = z.infer<typeof AppFormValues>;

export const NewAppConnection = z.object({
  slug: AppSlug,
  scope: IntegrationScope.default('personal'),
  formData: AppFormValues.optional(),
  name: z.string().trim().min(1).max(100).optional(),
  /** The connector of this app to sign in again, in place; left out, a new one is added. */
  reconnectId: Id.optional(),
});

export type NewAppConnection = z.infer<typeof NewAppConnection>;

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** The apps whose name or slug has `query`, those that start with it first. */
export const matchingApps = <App extends Pick<CatalogApp, 'slug' | 'name'>>(
  apps: App[],
  query: string,
) => {
  const wanted = plain(query);

  if (!wanted) return [];

  const starts = apps.filter(({ name }) => plain(name).startsWith(wanted));

  const has = apps.filter(
    (app) =>
      !starts.includes(app) && [app.name, app.slug].some((text) => plain(text).includes(wanted)),
  );

  return [...starts, ...has];
};
