import { productCategories } from '@erxes/core-db/schema';
import { createSelectSchema, createUpdateSchema } from 'drizzle-zod';
import { z } from 'zod';
import { Id, isoDate, listOf } from './common';
import { productsBase as base } from './products';

export const ProductCategory = createSelectSchema(productCategories, {
  id: Id,
  parentId: () => Id,
  createdAt: isoDate,
}).pick({
  id: true,
  name: true,
  /** The organisation's own code, unique when set (3.x's category code). */
  code: true,
  parentId: true,
  createdAt: true,
});

export type ProductCategory = z.infer<typeof ProductCategory>;

const CategoryFields = createUpdateSchema(productCategories, {
  name: (name) => name.trim().min(1).max(100),
  code: (code) => code.trim().min(1).max(100),
  parentId: () => Id,
}).pick({ name: true, code: true, parentId: true });

/** Groups of products, nested by `parentId`. */
export const productCategoriesContract = {
  list: base
    .route({
      method: 'GET',
      path: '/product-categories',
      summary: 'List product categories',
      description: 'Every category, by name',
    })
    .output(listOf(ProductCategory)),
  create: base
    .route({
      method: 'POST',
      path: '/product-categories',
      successStatus: 201,
      summary: 'Add a product category',
      description:
        'A code, when given, is unique whatever its case. Without a code the name is unique under its parent; with one it may repeat. 409 TAKEN (a code another category has, or the name of a category without a code under the same parent); 400 INVALID_CATEGORY',
    })
    .input(CategoryFields.required({ name: true }))
    .output(ProductCategory),
  update: base
    .route({
      method: 'PATCH',
      path: '/product-categories/{id}',
      summary: 'Change a product category',
      description:
        'No code (null) clears it. 409 TAKEN (a code another category has, or the name of a category without a code under the same parent); 400 INVALID_CATEGORY (unknown parent, or one of its own)',
    })
    .input(
      CategoryFields.extend({ id: Id }).refine(
        (value) => Object.keys(value).some((key) => key !== 'id'),
        'nothing to update',
      ),
    )
    .output(ProductCategory),
  remove: base
    .route({
      method: 'DELETE',
      path: '/product-categories/{id}',
      summary: 'Delete a product category',
      description:
        'Delete an empty category; its products lose it. 409 CATEGORY_HAS_CHILDREN while it has subcategories',
    })
    .input(z.object({ id: Id }))
    .output(z.object({ ok: z.literal(true) })),
};
