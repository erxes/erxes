import type { ConditionGroup, PluginManifest } from '@erxes/core-contract';
import { pluginInstallations } from '@erxes/core-db';
import { and, eq, sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { pluginRoleSql } from '~/modules/plugins/pluginRole';
import { rule, useContacts } from './contacts.fixture';
import { adminDb, useTestDatabase } from './db';

const ITEMS = 'subject.related.xy.items';

const MANIFEST: PluginManifest = {
  title: 'XY',
  version: '1',
  scopes: [],
  permissions: [{ action: 'xy.items.view', label: 'View items' }],
  relations: [
    {
      key: 'items',
      contentType: 'customer',
      label: 'Items',
      view: 'xy_customer_items',
      permission: 'xy.items.view',
      fields: [
        // No lowest amount: the filter lists the measures the plugin names.
        {
          key: 'amount',
          label: 'Amount',
          type: 'number',
          money: true,
          measures: ['sum', 'avg', 'max'],
        },
        { key: 'stage', label: 'Stage', type: 'select', options: ['Won', 'Lost'] },
        { key: 'closed_on', label: 'Closed', type: 'date' },
        { key: 'product_id', label: 'Product', type: 'product' },
      ],
    },
  ],
};

/** The plugin's own table and view, made as its database role, like its migrations would. */
const PLUGIN_SQL = `
  GRANT erxes_plugin_xy TO current_user;
  SET ROLE erxes_plugin_xy;
  CREATE TABLE xy_items (
    id text PRIMARY KEY, org_id text NOT NULL, customer_id text, amount numeric, stage text, closed_on date,
    product_id text
  );
  SELECT core_enable_tenant_rls('xy_items');
  CREATE VIEW xy_customer_items AS
    SELECT org_id, customer_id AS record_id, amount, stage, closed_on, product_id FROM xy_items;
  GRANT SELECT ON xy_customer_items TO erxes_core_reader;
  CREATE VIEW xy_unshared AS SELECT customer_id AS record_id FROM xy_items;
  RESET ROLE;
  CREATE VIEW xy_not_its_own AS SELECT id AS record_id FROM core_customers;
  GRANT SELECT ON xy_not_its_own TO erxes_core_reader;
`;

const ago = (days: number) => sql`current_date - ${days}::int`;

/** "Has a item where …". */
const itemsWhere = (where: ConditionGroup['rules']): ConditionGroup['rules'][number] => ({
  path: `${ITEMS}.count`,
  op: 'gte',
  value: 1,
  where: { match: 'all', rules: where },
});

describe('relation filters: customers by a plugin’s records', { timeout: 300_000 }, () => {
  useTestDatabase();

  const t = useContacts();
  const found = (filter: ConditionGroup) => t.customersWhere(filter);

  beforeAll(async () => {
    await adminDb().execute(sql.raw(pluginRoleSql('xy')));
    await adminDb().execute(sql.raw(PLUGIN_SQL));
    await t.client(await t.pluginToken()).plugins.registerManifest(MANIFEST);

    const { bat, dorj, saraa } = t.contacts;

    // Bat: won 1500 ten days ago (product p1), lost 300 a hundred days ago (p2). Dorj: won 200
    // seventy days ago (p2). Saraa: none here; Globex's item on her id stays in Globex.
    for (const [id, org, customer, amount, stage, days, product] of [
      ['d1', t.ids.org, bat, 1500, 'Won', 10, 'p1'],
      ['d2', t.ids.org, bat, 300, 'Lost', 100, 'p2'],
      ['d3', t.ids.org, dorj, 200, 'Won', 70, 'p2'],
      ['d4', t.ids.otherOrg, saraa, 9000, 'Won', 1, 'p1'],
    ] as const) {
      await adminDb().execute(
        sql`insert into xy_items values (${id}, ${org}, ${customer}, ${amount}, ${stage}, ${ago(days)}, ${product})`,
      );
    }
  });

  it('lists each relation’s measures, with the fields its rules narrow by', async () => {
    const fields = (await t.owner().views.fields({ recordType: 'customer' })).data;
    const ofItems = fields.filter((field) => field.path.startsWith(ITEMS));

    expect(ofItems.map((field) => [field.path, field.label, field.type])).toEqual([
      [`${ITEMS}.count`, 'Items: count', 'number'],
      [`${ITEMS}.sum.amount`, 'Items: Amount (total)', 'number'],
      [`${ITEMS}.avg.amount`, 'Items: Amount (average)', 'number'],
      [`${ITEMS}.max.amount`, 'Items: Amount (highest)', 'number'],
      [`${ITEMS}.min.closed_on`, 'Items: Closed (earliest)', 'date'],
      [`${ITEMS}.max.closed_on`, 'Items: Closed (latest)', 'date'],
    ]);
    expect(ofItems[1]).toMatchObject({ group: 'plugin', groupLabel: 'XY', currency: 'USD' });
    expect(ofItems[0]?.relation?.fields.map((field) => [field.path, field.type])).toEqual([
      ['subject.amount', 'number'],
      ['subject.stage', 'select'],
      ['subject.closed_on', 'date'],
      ['subject.product_id', 'product'],
    ]);
    // Companies have no items here.
    expect(
      (await t.owner().views.fields({ recordType: 'company' })).data.some((field) =>
        field.path.startsWith('subject.related.'),
      ),
    ).toBe(false);
  });

  it('filters by how many, totals, extremes and dates, counting records with none', async () => {
    expect(await found(rule(`${ITEMS}.count`, 'gte', 2))).toEqual(['Bat']);
    expect(await found(rule(`${ITEMS}.count`, 'eq', 0))).toEqual(['Saraa']);
    expect(await found(rule(`${ITEMS}.count`, 'lt', 2))).toEqual(['Dorj', 'Saraa']);
    expect(await found(rule(`${ITEMS}.count`, 'neq', 1))).toEqual(['Bat', 'Saraa']);
    expect(await found(rule(`${ITEMS}.count`, 'exists'))).toEqual(['Bat', 'Dorj']);
    expect(await found(rule(`${ITEMS}.count`, 'not_exists'))).toEqual(['Saraa']);
    expect(await found(rule(`${ITEMS}.sum.amount`, 'gt', 1000))).toEqual(['Bat']);
    expect(await found(rule(`${ITEMS}.sum.amount`, 'lt', 500))).toEqual(['Dorj', 'Saraa']);
    expect(await found(rule(`${ITEMS}.avg.amount`, 'gte', 900))).toEqual(['Bat']);
    // No items has no highest amount.
    expect(await found(rule(`${ITEMS}.max.amount`, 'lt', 1000))).toEqual(['Dorj']);
    expect(
      await found(rule(`${ITEMS}.max.closed_on`, 'more_than_ago', { amount: 30, unit: 'days' })),
    ).toEqual(['Dorj']);
    expect(
      await found(rule(`${ITEMS}.max.closed_on`, 'within_last', { amount: 30, unit: 'days' })),
    ).toEqual(['Bat']);
    expect(
      await found(rule(`${ITEMS}.min.closed_on`, 'more_than_ago', { amount: 90, unit: 'days' })),
    ).toEqual(['Bat']);
  });

  it('narrows the related records with where, and combines with other rules', async () => {
    expect(
      await found({
        match: 'all',
        rules: [itemsWhere([{ path: 'subject.stage', op: 'in', value: ['Won'] }])],
      }),
    ).toEqual(['Bat', 'Dorj']);
    // A product field holds product ids: "bought p1", "never bought p2".
    expect(
      await found({
        match: 'all',
        rules: [itemsWhere([{ path: 'subject.product_id', op: 'in', value: ['p1'] }])],
      }),
    ).toEqual(['Bat']);
    expect(
      await found({
        match: 'all',
        rules: [
          {
            path: `${ITEMS}.count`,
            op: 'eq',
            value: 0,
            where: {
              match: 'all',
              rules: [{ path: 'subject.product_id', op: 'eq', value: 'p2' }],
            },
          },
        ],
      }),
    ).toEqual(['Saraa']);
    expect(
      await found({
        match: 'all',
        rules: [
          {
            path: `${ITEMS}.sum.amount`,
            op: 'lt',
            value: 100,
            where: {
              match: 'all',
              rules: [
                { path: 'subject.stage', op: 'eq', value: 'Lost' },
                {
                  path: 'subject.closed_on',
                  op: 'within_last',
                  value: { amount: 1, unit: 'months' },
                },
              ],
            },
          },
        ],
      }),
    ).toEqual(['Bat', 'Dorj', 'Saraa']);
    // Won a item and isn't a lead: Dorj.
    expect(
      await found({
        match: 'all',
        rules: [
          itemsWhere([{ path: 'subject.stage', op: 'eq', value: 'Won' }]),
          { path: 'subject.state', op: 'eq', value: 'customer' },
        ],
      }),
    ).toEqual(['Dorj']);
    // Leads, or anyone who lost a item.
    expect(
      await found({
        match: 'any',
        rules: [
          { path: 'subject.state', op: 'eq', value: 'lead' },
          itemsWhere([{ path: 'subject.stage', op: 'eq', value: 'Lost' }]),
        ],
      }),
    ).toEqual(['Bat']);
  });

  it('refuses rules that do not fit, and relations the member or the plugin cannot use', async () => {
    const refused = { code: 'INVALID_FILTER' };

    await expect(
      found({
        match: 'all',
        rules: [itemsWhere([{ path: 'subject.nope', op: 'eq', value: 'x' }])],
      }),
    ).rejects.toMatchObject(refused);
    await expect(
      found({
        match: 'all',
        rules: [
          { path: 'subject.firstName', op: 'eq', value: 'Bat', where: { match: 'all', rules: [] } },
        ],
      }),
    ).rejects.toMatchObject(refused);
    await expect(found(rule(`${ITEMS}.sum.stage`, 'gt', 1))).rejects.toMatchObject(refused);
    // A measure the plugin doesn't list.
    await expect(found(rule(`${ITEMS}.min.amount`, 'gt', 1))).rejects.toMatchObject(refused);

    // The viewer's role lacks xy.items.view: no item fields, no item rules.
    const viewer = t.viewer();

    expect(
      (await viewer.views.fields({ recordType: 'customer' })).data.some((field) =>
        field.path.startsWith(ITEMS),
      ),
    ).toBe(false);
    await expect(t.customersWhere(rule(`${ITEMS}.count`, 'gte', 1), viewer)).rejects.toMatchObject(
      refused,
    );

    // Uninstalled, the plugin's relations go.
    const installation = and(
      eq(pluginInstallations.orgId, t.ids.org),
      eq(pluginInstallations.plugin, 'xy'),
    );

    await adminDb().update(pluginInstallations).set({ status: 'disabled' }).where(installation);
    await expect(found(rule(`${ITEMS}.count`, 'gte', 1))).rejects.toMatchObject(refused);
    await adminDb().update(pluginInstallations).set({ status: 'active' }).where(installation);
  });

  it('reads only views the plugin owns and shares, and only plugin-named ones register', async () => {
    const service = t.client(await t.pluginToken());

    const withView = (view: string, permission = 'xy.items.view'): PluginManifest => ({
      ...MANIFEST,
      relations: [
        { key: 'items', contentType: 'customer', label: 'Items', view, permission, fields: [] },
      ],
    });

    await expect(
      service.plugins.registerManifest(withView('core_customers')),
    ).rejects.toMatchObject({ code: 'NAMESPACE_REQUIRED' });
    await expect(
      service.plugins.registerManifest(withView('xy_customer_items', 'xy.nope')),
    ).rejects.toMatchObject({ code: 'UNKNOWN_PERMISSION', data: { permissions: ['xy.nope'] } });

    const notReady = { code: 'INVALID_FILTER', message: "Items can't be filtered by yet" };

    // Core's owner made this one: not the plugin's, so never read.
    await service.plugins.registerManifest(withView('xy_not_its_own'));
    await expect(found(rule(`${ITEMS}.count`, 'gte', 1))).rejects.toMatchObject(notReady);

    // The plugin's, but not granted to core.
    await service.plugins.registerManifest(withView('xy_unshared'));
    await expect(found(rule(`${ITEMS}.count`, 'gte', 1))).rejects.toMatchObject(notReady);

    await service.plugins.registerManifest(MANIFEST);
    expect(await found(rule(`${ITEMS}.count`, 'gte', 1))).toEqual(['Bat', 'Dorj']);
  });
});
