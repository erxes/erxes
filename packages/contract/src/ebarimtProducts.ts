import { ebarimtProductGroups, ebarimtProductRules } from '@erxes/core-db/schema';
import { oc } from '@orpc/contract';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { CursorQuery, cursorPageOf, Id, isoDate, listOf, QueryBoolean } from './common';
import { COMMON_ERRORS } from './errors';
import { EbarimtTaxType } from './values';

/** Ids, each once: a rule naming a config twice would lose both on removing it. */
const ids = (max: number) =>
  z
    .array(Id)
    .max(max)
    .transform((list) => [...new Set(list)]);

/**
 * A product rule: the products it covers (listed, or in a listed category or one below it), on
 * the receipts of `settingsIds` (empty: every config), and the tax it sets. A rule naming a product
 * beats its category's, a category's beats its parent's: an exception is a rule of its own.
 */
export const EbarimtProductRule = createSelectSchema(ebarimtProductRules, {
  productIds: z.array(z.string()),
  categoryIds: z.array(z.string()),
  settingsIds: z.array(z.string()),
  createdAt: isoDate,
  updatedAt: isoDate,
}).pick({
  id: true,
  title: true,
  /** `vat` sets `taxType` and `taxCode`; `ctax` sets `taxPercent`, the city tax. */
  kind: true,
  productIds: true,
  categoryIds: true,
  settingsIds: true,
  taxType: true,
  taxCode: true,
  taxPercent: true,
  createdAt: true,
  updatedAt: true,
});

export type EbarimtProductRule = z.infer<typeof EbarimtProductRule>;

const covers = {
  title: z.string().trim().min(1).max(100),
  productIds: ids(500).default([]),
  categoryIds: ids(100).default([]),
  settingsIds: ids(50).default([]),
};

/** A `vat` rule taxes its lines `taxType`, with the tax office's code; a `ctax` rule sets their city tax. */
const EbarimtProductRuleInput = z
  .discriminatedUnion('kind', [
    z.object({
      ...covers,
      kind: z.literal('vat'),
      taxType: EbarimtTaxType,
      taxCode: z.string().trim().max(20).nullable().default(null),
    }),
    z.object({
      ...covers,
      kind: z.literal('ctax'),
      taxPercent: z.number().min(0).max(100),
    }),
  ])
  .refine(
    (rule) => rule.productIds.length > 0 || rule.categoryIds.length > 0,
    'a product or a category',
  );

export type EbarimtProductRuleInput = z.input<typeof EbarimtProductRuleInput>;

/** A rule as the API gets it, its lists defaulted. */
export type EbarimtProductRuleValues = z.output<typeof EbarimtProductRuleInput>;

/** A main product sold with a sub product, as one receipt line. */
export const EbarimtProductGroup = createSelectSchema(ebarimtProductGroups, {
  createdAt: isoDate,
  updatedAt: isoDate,
}).pick({
  id: true,
  mainProductId: true,
  subProductId: true,
  /** Groups apply in this order: a product in two groups pairs with the first. */
  sortOrder: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
});

export type EbarimtProductGroup = z.infer<typeof EbarimtProductGroup>;

const ProductLabel = z.object({ code: z.string().nullable(), name: z.string() });

/** A group as the list shows it: with its two products' code and name, read in the same query. */
export const EbarimtProductGroupRow = EbarimtProductGroup.extend({
  main: ProductLabel,
  sub: ProductLabel,
});

export type EbarimtProductGroupRow = z.infer<typeof EbarimtProductGroupRow>;

const EbarimtProductGroupInput = z
  .object({
    mainProductId: Id,
    subProductId: Id,
    sortOrder: z.number().int().min(0).max(100_000).default(0),
    isActive: z.boolean().default(true),
  })
  .refine((group) => group.mainProductId !== group.subProductId, {
    path: ['subProductId'],
    message: 'a product other than the main one',
  });

/** Which groups a page holds: by either product's text, by product, by state. */
export const EbarimtProductGroupQuery = CursorQuery.extend({
  search: z.string().trim().min(1).max(100).optional(),
  mainProductId: Id.optional(),
  subProductId: Id.optional(),
  isActive: QueryBoolean.optional(),
});

export type EbarimtProductGroupQuery = z.output<typeof EbarimtProductGroupQuery>;

const base = oc.errors(COMMON_ERRORS);

const Ok = z.object({ ok: z.literal(true) });

/**
 * How eBarimt receipts tax and combine products (Settings › Integrations › eBarimt):
 * product rules tax some products otherwise than their config, product groups put a main product
 * and its sub product on one receipt line. Both apply to the receipts core sends.
 */
export const ebarimtProductsContract = {
  productRules: base
    .route({
      method: 'GET',
      path: '/ebarimt/product-rules',
      summary: 'List eBarimt product rules',
      description:
        'The rules, oldest first. Of each kind, the rule closest to a line’s product taxes it: one naming the product, else one naming the product it is a variant of, else its category’s, else the nearest category above',
    })
    .output(listOf(EbarimtProductRule)),
  createProductRule: base
    .route({
      method: 'POST',
      path: '/ebarimt/product-rules',
      successStatus: 201,
      summary: 'Add an eBarimt product rule',
      description:
        'Tax some products otherwise: a `vat` rule sets their tax type and code, a `ctax` rule their city tax on configs that charge none (a config that charges city tax taxes every line still taxed at its own rate). To except a product from its category’s rule, give the product a rule of its own. 409 TAKEN when a rule of the same kind already names one of the products or categories for one of the configs (`field`, the rule as `id`, the ids as `values`); 400 INVALID_REFERENCE for an unknown config',
    })
    .input(EbarimtProductRuleInput)
    .output(EbarimtProductRule),
  updateProductRule: base
    .route({
      method: 'PUT',
      path: '/ebarimt/product-rules/{id}',
      summary: 'Change an eBarimt product rule',
      description: 'Replace a rule with the one given. 404 NOT_FOUND, 409 TAKEN as when adding one',
    })
    .input(z.object({ id: Id, rule: EbarimtProductRuleInput }))
    .output(EbarimtProductRule),
  removeProductRule: base
    .route({
      method: 'DELETE',
      path: '/ebarimt/product-rules/{id}',
      summary: 'Remove an eBarimt product rule',
      description: 'Remove a rule; receipts sent from now on no longer follow it',
    })
    .input(z.object({ id: Id }))
    .output(Ok),
  productGroups: base
    .route({
      method: 'GET',
      path: '/ebarimt/product-groups',
      summary: 'List eBarimt product groups',
      description:
        'A page of groups in the order they apply. `search` matches either product’s name, short name or code, or is one of its barcodes; `mainProductId` and `subProductId` keep the groups of that product; `isActive` the groups on or off. Plugins read them (payments:read) to put their own receipts’ lines together as core’s are',
    })
    .input(EbarimtProductGroupQuery)
    .output(cursorPageOf(EbarimtProductGroupRow)),
  createProductGroup: base
    .route({
      method: 'POST',
      path: '/ebarimt/product-groups',
      successStatus: 201,
      summary: 'Add an eBarimt product group',
      description:
        'Put a main product and its sub product on one receipt line. 409 TAKEN when the main product has a group, 400 INVALID_REFERENCE for an unknown product',
    })
    .input(EbarimtProductGroupInput)
    .output(EbarimtProductGroup),
  updateProductGroup: base
    .route({
      method: 'PUT',
      path: '/ebarimt/product-groups/{id}',
      summary: 'Change an eBarimt product group',
      description: 'Replace a group with the one given. 404 NOT_FOUND, 409 TAKEN',
    })
    .input(z.object({ id: Id, group: EbarimtProductGroupInput }))
    .output(EbarimtProductGroup),
  removeProductGroup: base
    .route({
      method: 'DELETE',
      path: '/ebarimt/product-groups/{id}',
      summary: 'Remove an eBarimt product group',
      description: 'Remove a group; its products go on receipts as their own lines again',
    })
    .input(z.object({ id: Id }))
    .output(Ok),
};
