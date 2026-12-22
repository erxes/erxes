import { PRODUCT_STATUSES } from '@erxes/core-db/enums';
import { products } from '@erxes/core-db/schema';
import { oc } from '@orpc/contract';
import { COMMON_ERRORS, ERRORS } from './errors';
import { createSelectSchema, createUpdateSchema } from 'drizzle-zod';
import { z } from 'zod';
import { ProductId } from './records';
import { ProductKind, PluginName } from './values';
import { CursorQuery, cursorPageOf, Id, IdList, isoDate, QueryBoolean } from './common';
import { Currency } from './money';
import {
  DataExtensionValues,
  DataExtensionValuesInput,
  DataSortQuery,
} from './dataExtensionValues';

export const ProductStatus = z.enum(PRODUCT_STATUSES);

export type ProductStatus = z.infer<typeof ProductStatus>;

/**
 * One item of the organisation's shared catalog. Every plugin points at the
 * same product id; what only one plugin needs (stock, storefront pages,
 * delivery rules) stays in that plugin, keyed by the id.
 */
const int = () => z.int();

/** Another unit the product is counted in: one `unit` holds `ratio` of the product's own unit. */
export const ProductSubUnit = z.object({
  unit: z.string().trim().min(1).max(20),
  ratio: z.number().positive().max(1_000_000_000),
});

export type ProductSubUnit = z.infer<typeof ProductSubUnit>;

export const Product = createSelectSchema(products, {
  id: ProductId,
  categoryId: () => Id,
  parentId: () => Id,
  subUnits: () => z.array(ProductSubUnit),
  variantOptions: () => z.record(z.string(), z.string()),
  price: int,
  imageIds: () => z.array(Id),
  weightGrams: int,
  lengthMm: int,
  widthMm: int,
  heightMm: int,
  createdAt: isoDate,
  updatedAt: isoDate,
  archivedAt: isoDate,
})
  .pick({
    id: true,
    kind: true,
    status: true,
    name: true,
    shortName: true,
    code: true,
    categoryId: true,
    description: true,
    unit: true,
    /** Other units it is counted in: a box of 12 is `{ unit: 'box', ratio: 12 }`. */
    subUnits: true,
    /** `lot` or `serial`: its stock moves name a lot, and sales take the ones that expire first. */
    stockTracking: true,
    /** In the currency's smallest unit ($12.50 → 1250, ₮1,500 → 150000), like invoices. */
    price: true,
    /** ISO 4217; the organisation's currency unless set. */
    currency: true,
    /** Core file ids; the first is the main image. */
    imageIds: true,
    weightGrams: true,
    lengthMm: true,
    widthMm: true,
    heightMm: true,
    /** The item this product is a variant of; variants are products of their own. */
    parentId: true,
    /** What sets the variant apart, by option name: `{ Size: 'M', Color: 'Red' }`. */
    variantOptions: true,
    /** The plugins that use it (`ecom`, `tms`); each lists its own by default. */
    plugins: true,
    createdAt: true,
    updatedAt: true,
    archivedAt: true,
  })
  .extend({
    /**
     * Every barcode it is sold under, the receipt's first, each once. Packs or flavours that
     * share its stock and price; a version with its own is a variant. Another product may have
     * the same barcode (the same goods kept apart by unit or for the books).
     */
    barcodes: z.array(z.string()),
    /** Deprecated: the first of `barcodes`, or null. Read `barcodes`. */
    barcode: z.string().nullable().meta({ deprecated: true }),
    /** Product tags (`tags.list({ type: 'product' })`), in the order they were added. */
    tagIds: z.array(Id),
  });

export type Product = z.infer<typeof Product>;

/** A product as its get, list, create and update answer: with the Data Extensions values the caller may read. */
export const ProductWithValues = Product.extend({ values: DataExtensionValues });

export type ProductWithValues = z.infer<typeof ProductWithValues>;

const size = () => z.int().min(0).max(100_000_000);

const Barcode = z.string().trim().min(1).max(100);

/** At most 10 options, each a short name and value. */
const VariantOptions = z
  .record(z.string().trim().min(1).max(50), z.string().trim().min(1).max(100))
  .refine((options) => Object.keys(options).length <= 10, 'at most 10 options');

/** What a create or update may set; every field is optional here. */
const ProductFields = createUpdateSchema(products, {
  name: (name) => name.trim().min(1).max(200),
  shortName: (name) => name.trim().min(1).max(100),
  code: (code) => code.trim().min(1).max(100),
  subUnits: () =>
    z
      .array(ProductSubUnit)
      .max(20)
      .refine(
        (units) => new Set(units.map((item) => item.unit.toLowerCase())).size === units.length,
        'each unit once',
      ),
  categoryId: () => Id,
  parentId: () => Id,
  variantOptions: () => VariantOptions,
  description: (value) => value.trim().max(10_000),
  unit: (unit) => unit.trim().min(1).max(20),
  price: () => z.int().min(0).max(100_000_000_000_00),
  currency: () => Currency,
  imageIds: () => z.array(Id).max(20),
  weightGrams: size,
  lengthMm: size,
  widthMm: size,
  heightMm: size,
  /**
   * Members add the plugins that use it; a plugin that creates a product uses it itself, and only
   * the plugin stops using it.
   */
  plugins: () => z.array(PluginName).max(50),
})
  .pick({
    kind: true,
    name: true,
    shortName: true,
    code: true,
    categoryId: true,
    /** Makes it a variant of that item (not itself a variant, of the same kind); `null` makes it an item again. 400 INVALID_PRODUCT. */
    parentId: true,
    variantOptions: true,
    description: true,
    unit: true,
    /** The other units it has after the change; none is `unit`. 400 INVALID_INPUT. */
    subUnits: true,
    stockTracking: true,
    price: true,
    currency: true,
    imageIds: true,
    weightGrams: true,
    lengthMm: true,
    widthMm: true,
    heightMm: true,
    plugins: true,
  })
  .extend({
    /** The barcodes it has after the change, in order; a repeat is dropped. Other products may share them. */
    barcodes: z.array(Barcode).max(50).optional(),
    /** Deprecated: sets the first of `barcodes` (`null` removes it). Send `barcodes`. */
    barcode: Barcode.nullable().optional().meta({ deprecated: true }),
    /** The product tags it has after the change. 400 INVALID_TAG. */
    tagIds: z.array(Id).max(50).optional(),
    /**
     * Sets the given Data Extensions values by field key (the organisation's own product
     * fields: brand, warranty); `null` clears one. Others stay.
     */
    values: DataExtensionValuesInput.optional(),
  });

/**
 * The organisation's catalog of goods and services, shared by every plugin.
 * Products are archived, never deleted: orders and invoices keep pointing at
 * them. Plugins read with `products:read` and write with `products:write`.
 * `productsBase` adds what these and the category procedures answer with besides the common errors.
 */
export const productsBase = oc.errors({
  ...COMMON_ERRORS,
  CATEGORY_HAS_CHILDREN: ERRORS.CATEGORY_HAS_CHILDREN,
  INVALID_CATEGORY: ERRORS.INVALID_CATEGORY,
  INVALID_FILE: ERRORS.INVALID_FILE,
  INVALID_PRODUCT: ERRORS.INVALID_PRODUCT,
  INVALID_TAG: ERRORS.INVALID_TAG,
  LIMIT_EXCEEDED: ERRORS.LIMIT_EXCEEDED,
  NOTHING_TO_RETRY: ERRORS.NOTHING_TO_RETRY,
  PLUGIN_FIELD: ERRORS.PLUGIN_FIELD,
  PLUGIN_NOT_INSTALLED: ERRORS.PLUGIN_NOT_INSTALLED,
  PLUGIN_USES_PRODUCT: ERRORS.PLUGIN_USES_PRODUCT,
  SUBJECT_REQUIRED: ERRORS.SUBJECT_REQUIRED,
});

export const productsContract = {
  list: productsBase
    .route({
      method: 'GET',
      path: '/products',
      summary: 'List products',
      description:
        'Products by code (code point order, those without a code last), or by `sortField`. A plugin gets the products it uses unless `all`; members filter by `plugin`',
    })
    .input(
      CursorQuery.extend({
        search: z.string().trim().max(100).optional(),
        kind: ProductKind.optional(),
        status: ProductStatus.default('active'),
        /** That category and its subcategories. */
        categoryId: Id.optional(),
        /** The variants of that item. */
        parentId: Id.optional(),
        /** Products with any of these tags: `?tagIds=a,b`. */
        tagIds: IdList.optional(),
        plugin: PluginName.optional(),
        all: QueryBoolean.default(false),
        /** A filter on `views.fields({ recordType: 'product' })`: JSON of a condition group (`RecordFilter`), as views save it. */
        filter: z.string().max(20_000).optional(),
        /** With `departmentId`, the place `minRemainder` and `maxRemainder` read (either left out for none). */
        branchId: Id.optional(),
        departmentId: Id.optional(),
        /** Stock at least this: in the place named, where its stock is set; else the total over every place. */
        minRemainder: z.coerce.number().optional(),
        /** Stock at most this, read as `minRemainder` is. */
        maxRemainder: z.coerce.number().optional(),
      }).extend(DataSortQuery.shape),
    )
    .output(cursorPageOf(ProductWithValues)),
  nextCode: productsBase
    .route({
      method: 'GET',
      path: '/products/next-code',
      summary: 'Suggest the next product code',
      description:
        "The first free code after the category's highest one (the longest, then the greatest, over its subcategories too), counting up its last number: `A-009` → `A-010`, or `A-011` when another category has `A-010`. Null when the category has no coded product or its highest code doesn't end in a number",
    })
    .input(z.object({ categoryId: Id }))
    .output(z.object({ code: z.string().nullable() })),
  get: productsBase
    .route({
      method: 'GET',
      path: '/products/{id}',
      summary: 'Get a product',
      description: 'One product, by id',
    })
    .input(z.object({ id: Id }))
    .output(ProductWithValues),
  lookup: productsBase
    .route({
      method: 'GET',
      path: '/products/lookup',
      summary: 'Get products by id',
      description:
        'The given products (archived ones too), with their Data Extensions values, for order lines: `?ids=a,b`, at most 100',
    })
    .input(z.object({ ids: IdList }))
    .output(z.object({ data: z.array(ProductWithValues).max(100) })),
  create: productsBase
    .route({
      method: 'POST',
      path: '/products',
      successStatus: 201,
      summary: 'Add a product',
      description:
        "409 TAKEN for a code, with the existing product's id in `data.id` (a plugin can `use` it instead); barcodes may repeat across products. 400 INVALID_CATEGORY, INVALID_FILE, PLUGIN_NOT_INSTALLED",
    })
    .input(ProductFields.required({ kind: true, name: true }))
    .output(ProductWithValues),
  update: productsBase
    .route({
      method: 'PATCH',
      path: '/products/{id}',
      summary: 'Change a product',
      description:
        "Change a product. `plugins` is members only and only grows: an installed plugin leaves it by `use`, and taking one off is 409 PLUGIN_USES_PRODUCT (`data.plugins`); an uninstalled one's name may go. Errors as for create",
    })
    .input(
      ProductFields.extend({ id: Id }).refine(
        (value) => Object.keys(value).some((key) => key !== 'id'),
        'nothing to update',
      ),
    )
    .output(ProductWithValues),
  use: productsBase
    .route({
      method: 'POST',
      path: '/products/use',
      summary: 'Use or stop using products in a plugin',
      description:
        'A plugin starts (`used`) or stops using products, so they appear in its lists (plugins only)',
    })
    .input(z.object({ ids: z.array(Id).min(1).max(100), used: z.boolean() }))
    .output(z.object({ data: z.array(Product).max(100) })),
  archive: productsBase
    .route({
      method: 'POST',
      path: '/products/{id}/archive',
      summary: 'Archive a product',
      description: 'Take a product out of lists and pickers; orders and invoices keep it',
    })
    .input(z.object({ id: Id }))
    .output(ProductWithValues),
  restore: productsBase
    .route({
      method: 'POST',
      path: '/products/{id}/restore',
      summary: 'Restore an archived product',
      description: 'Make an archived product active again',
    })
    .input(z.object({ id: Id }))
    .output(ProductWithValues),
};
