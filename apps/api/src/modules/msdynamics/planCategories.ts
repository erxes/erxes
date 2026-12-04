import { type Db, productCategories } from '@erxes/core-db';
import { eq, isNotNull } from 'drizzle-orm';
import {
  createCategory,
  removeCategory,
  updateCategory,
} from '~/modules/products/productCategories.service';
import type { Category } from './catalog';
import { emptyPlan, type Plan } from './plan';

/** How deep a category sits, so a parent is made before its children. */
const depthOf = (code: string, byCode: Map<string, Category>, seen = new Set<string>()): number => {
  const parent = byCode.get(code)?.Parent_Category;

  if (!parent || seen.has(code) || !byCode.has(parent)) return 0;

  seen.add(code);

  return 1 + depthOf(parent, byCode, seen);
};

/** The id of the category with that code, as it is when the row is synced. */
const categoryIdOf = async (tx: Db, code: string | null) => {
  if (!code) return null;

  const [row] = await tx
    .select({ id: productCategories.id })
    .from(productCategories)
    .where(eq(productCategories.code, code))
    .limit(1);

  return row?.id ?? null;
};

/**
 * Product categories against the item categories, by code, parents first so a
 * new child finds its new parent; categories no item category has are removed
 * on delete (refused while anything is under them).
 */
export const planCategories = async (tx: Db, rows: Category[]): Promise<Plan> => {
  const plan = emptyPlan();
  const msdByCode = new Map(rows.map((row) => [row.Code, row]));

  const existing = await tx
    .select({
      id: productCategories.id,
      code: productCategories.code,
      name: productCategories.name,
      parentId: productCategories.parentId,
    })
    .from(productCategories)
    .where(isNotNull(productCategories.code));

  const byCode = new Map(existing.map((category) => [category.code, category]));
  const codeById = new Map(existing.map((category) => [category.id, category.code]));

  const ordered = [...msdByCode.values()].toSorted(
    (a, b) => depthOf(a.Code, msdByCode) - depthOf(b.Code, msdByCode),
  );

  for (const row of ordered) {
    const name = row.Description || row.Code;
    const parentCode = row.Parent_Category || null;
    const category = byCode.get(row.Code);
    const msd = { name, parent: parentCode };

    if (!category) {
      plan.create.push({
        row: { code: row.Code, name, id: null, msd, erxes: null },
        apply: async (into) =>
          createCategory(into, {
            name,
            code: row.Code,
            parentId: await categoryIdOf(into, parentCode),
          }),
      });

      continue;
    }

    const erxesParent = category.parentId ? (codeById.get(category.parentId) ?? null) : null;

    if (category.name === name && erxesParent === parentCode) {
      plan.matched += 1;

      continue;
    }

    plan.update.push({
      row: {
        code: row.Code,
        name,
        id: category.id,
        msd,
        erxes: { name: category.name, parent: erxesParent },
      },
      apply: async (into) =>
        updateCategory(into, category.id, { name, parentId: await categoryIdOf(into, parentCode) }),
    });
  }

  plan.delete = existing
    .filter((category) => category.code && !msdByCode.has(category.code))
    .map((category) => ({
      row: {
        code: category.code ?? '',
        name: category.name,
        id: category.id,
        msd: null,
        erxes: { name: category.name },
      },
      apply: (into) => removeCategory(into, category.id),
    }));

  return plan;
};
