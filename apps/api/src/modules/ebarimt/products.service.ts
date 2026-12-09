import type {
  coreContract,
  EbarimtProductGroupQuery,
  EbarimtProductRuleValues,
} from '@erxes/core-contract';
import {
  caller,
  type Db,
  ebarimtProductGroups,
  ebarimtProductRules,
  ebarimtSettings,
  newId,
  products,
  requestOrgId,
} from '@erxes/core-db';
import type { InferContractRouterInputs } from '@orpc/contract';
import { and, arrayOverlaps, eq, getTableColumns, inArray, ne, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { fail, notFound } from '~/http/errors';
import { keysetPage } from '~/lib/keyset';
import { lockKeys } from '~/lib/locks';
import { oneRow } from '~/lib/rows';
import { productSearch } from '~/modules/products/productList';
import { recordAudit } from '~/modules/audit/audit.service';
import { rulesOf } from './plan';

type Inputs = InferContractRouterInputs<typeof coreContract>['ebarimt'];

type RuleInput = EbarimtProductRuleValues;

type GroupInput = Inputs['createProductGroup'];

/** The rules, oldest first. */
export const listProductRules = async (client: Db) => ({ data: await rulesOf(client) });

const mainProduct = alias(products, 'main_product');

const subProduct = alias(products, 'sub_product');

/** The groups whose main or sub product the search finds: the products searched once. */
const groupSearch = (search: string) =>
  sql`exists (select 1 from ${products} where ${products.id} in (${ebarimtProductGroups.mainProductId}, ${ebarimtProductGroups.subProductId}) and ${productSearch(search)})`;

/** A page of the groups in the order they apply, found by product or state. */
export const listProductGroups = (client: Db, query: EbarimtProductGroupQuery) =>
  keysetPage(
    client,
    {
      table: ebarimtProductGroups,
      id: ebarimtProductGroups.id,
      createdAt: ebarimtProductGroups.createdAt,
      sort: { expr: sql`${ebarimtProductGroups.sortOrder}`, descending: false },
    },
    and(
      query.search ? groupSearch(query.search) : undefined,
      query.mainProductId ? eq(ebarimtProductGroups.mainProductId, query.mainProductId) : undefined,
      query.subProductId ? eq(ebarimtProductGroups.subProductId, query.subProductId) : undefined,
      query.isActive === undefined ? undefined : eq(ebarimtProductGroups.isActive, query.isActive),
    ),
    query,
    (where, orderBy, limit) =>
      client
        .select({
          ...getTableColumns(ebarimtProductGroups),
          main: { code: mainProduct.code, name: mainProduct.name },
          sub: { code: subProduct.code, name: subProduct.name },
        })
        .from(ebarimtProductGroups)
        .innerJoin(mainProduct, eq(mainProduct.id, ebarimtProductGroups.mainProductId))
        .innerJoin(subProduct, eq(subProduct.id, ebarimtProductGroups.subProductId))
        .where(where)
        .orderBy(...orderBy)
        .limit(limit),
  );

/** 400 INVALID_REFERENCE unless every config the rule names exists. */
const checkConfigs = async (client: Db, ids: string[]) => {
  if (!ids.length) return;

  const found = await client
    .select({ id: ebarimtSettings.id })
    .from(ebarimtSettings)
    .where(inArray(ebarimtSettings.id, ids));

  if (found.length !== new Set(ids).size) {
    throw fail('INVALID_REFERENCE', 'No such eBarimt config', { field: 'settingsIds' });
  }
};

/** The rules of `rule`'s kind whose configs share one with it: empty is every config. */
const sameScope = (rule: RuleInput) =>
  and(
    eq(ebarimtProductRules.kind, rule.kind),
    rule.settingsIds.length
      ? or(
          sql`cardinality(${ebarimtProductRules.settingsIds}) = 0`,
          arrayOverlaps(ebarimtProductRules.settingsIds, rule.settingsIds),
        )
      : undefined,
  );

/**
 * 409 TAKEN when another rule of the kind names one of the rule's products or categories for one
 * of its configs, so the rule closest to a product is always one. Saves wait for each other.
 */
const checkOverlap = async (client: Db, rule: RuleInput, id?: string) => {
  await lockKeys(client, [`ebarimt-product-rules:${requestOrgId()}`]);

  const [taken] = await client
    .select({
      id: ebarimtProductRules.id,
      title: ebarimtProductRules.title,
      productIds: ebarimtProductRules.productIds,
      categoryIds: ebarimtProductRules.categoryIds,
    })
    .from(ebarimtProductRules)
    .where(
      and(
        sameScope(rule),
        id ? ne(ebarimtProductRules.id, id) : undefined,
        or(
          rule.productIds.length
            ? arrayOverlaps(ebarimtProductRules.productIds, rule.productIds)
            : undefined,
          rule.categoryIds.length
            ? arrayOverlaps(ebarimtProductRules.categoryIds, rule.categoryIds)
            : undefined,
        ),
      ),
    )
    .limit(1);

  if (!taken) return;

  const sharedProducts = rule.productIds.filter((each) => taken.productIds.includes(each));

  throw fail('TAKEN', `The rule “${taken.title}” already covers some of these`, {
    field: sharedProducts.length ? 'productIds' : 'categoryIds',
    id: taken.id,
    values: sharedProducts.length
      ? sharedProducts
      : rule.categoryIds.filter((each) => taken.categoryIds.includes(each)),
  });
};

/**
 * A removed config leaves its rules: one that was only its goes (it can't become every config's),
 * the others lose it, so no rule names a config that is gone.
 */
export const forgetConfig = async (client: Db, settingsId: string) => {
  await client
    .delete(ebarimtProductRules)
    .where(
      and(
        arrayOverlaps(ebarimtProductRules.settingsIds, [settingsId]),
        sql`cardinality(array_remove(${ebarimtProductRules.settingsIds}, ${settingsId})) = 0`,
      ),
    );
  await client
    .update(ebarimtProductRules)
    .set({ settingsIds: sql`array_remove(${ebarimtProductRules.settingsIds}, ${settingsId})` })
    .where(arrayOverlaps(ebarimtProductRules.settingsIds, [settingsId]));
};

/** The rule's columns: a `vat` rule keeps no percent, a `ctax` rule no tax type or code. */
const ruleColumns = (rule: RuleInput) => {
  const { kind, title } = rule;

  const covers = {
    title,
    kind,
    productIds: rule.productIds,
    categoryIds: rule.categoryIds,
    settingsIds: rule.settingsIds,
    updatedBy: caller('user').userId,
  };

  return rule.kind === 'vat'
    ? { ...covers, taxType: rule.taxType, taxCode: rule.taxCode, taxPercent: null }
    : { ...covers, taxType: null, taxCode: null, taxPercent: rule.taxPercent };
};

const auditRule = (client: Db, action: string, row: typeof ebarimtProductRules.$inferSelect) =>
  recordAudit(client, {
    action,
    targetType: 'ebarimt_product_rule',
    targetId: row.id,
    targetLabel: row.title,
    metadata: { kind: row.kind, taxType: row.taxType, taxPercent: row.taxPercent },
  });

export const createProductRule = async (client: Db, input: RuleInput) => {
  await checkConfigs(client, input.settingsIds);
  await checkOverlap(client, input);

  const row = oneRow(
    await client
      .insert(ebarimtProductRules)
      .values({ ...ruleColumns(input), id: newId() })
      .returning(),
  );

  await auditRule(client, 'ebarimt.product_rule_added', row);

  return row;
};

export const updateProductRule = async (client: Db, id: string, input: RuleInput) => {
  await checkConfigs(client, input.settingsIds);
  await checkOverlap(client, input, id);

  const [row] = await client
    .update(ebarimtProductRules)
    .set({ ...ruleColumns(input), updatedAt: sql`now()` })
    .where(eq(ebarimtProductRules.id, id))
    .returning();

  if (!row) throw notFound('eBarimt product rule');

  await auditRule(client, 'ebarimt.product_rule_changed', row);

  return row;
};

export const removeProductRule = async (client: Db, id: string) => {
  const [row] = await client
    .delete(ebarimtProductRules)
    .where(eq(ebarimtProductRules.id, id))
    .returning();

  if (row) await auditRule(client, 'ebarimt.product_rule_removed', row);

  return { ok: true as const };
};

const auditGroup = (client: Db, action: string, row: typeof ebarimtProductGroups.$inferSelect) =>
  recordAudit(client, {
    action,
    targetType: 'ebarimt_product_group',
    targetId: row.id,
    metadata: {
      mainProductId: row.mainProductId,
      subProductId: row.subProductId,
      isActive: row.isActive,
    },
  });

export const createProductGroup = async (client: Db, input: GroupInput) => {
  const row = oneRow(
    await client
      .insert(ebarimtProductGroups)
      .values({ ...input, id: newId(), updatedBy: caller('user').userId })
      .returning(),
  );

  await auditGroup(client, 'ebarimt.product_group_added', row);

  return row;
};

export const updateProductGroup = async (client: Db, id: string, input: GroupInput) => {
  const [row] = await client
    .update(ebarimtProductGroups)
    .set({ ...input, updatedBy: caller('user').userId, updatedAt: sql`now()` })
    .where(eq(ebarimtProductGroups.id, id))
    .returning();

  if (!row) throw notFound('eBarimt product group');

  await auditGroup(client, 'ebarimt.product_group_changed', row);

  return row;
};

export const removeProductGroup = async (client: Db, id: string) => {
  const [row] = await client
    .delete(ebarimtProductGroups)
    .where(eq(ebarimtProductGroups.id, id))
    .returning();

  if (row) await auditGroup(client, 'ebarimt.product_group_removed', row);

  return { ok: true as const };
};
