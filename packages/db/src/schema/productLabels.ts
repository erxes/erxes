import { boolean, check, doublePrecision, foreignKey, integer, text } from 'drizzle-orm/pg-core';
import { PRODUCT_LABEL_PAPERS, PRODUCT_LABEL_STYLES } from '../enums';
import { inList, orgIdColumn, pgTable } from '../table';
import { createdAt, updatedAt } from './common';
import { organizations } from './organizations';

/**
 * How an organisation's product labels print, one row each; none until someone changes the
 * defaults. The roll's and the sheet's sizes are both kept, whichever paper is in use.
 */
export const productLabelSettings = pgTable(
  'product_label_settings',
  {
    orgId: orgIdColumn().primaryKey(),
    style: text({ enum: PRODUCT_LABEL_STYLES }).notNull(),
    paper: text({ enum: PRODUCT_LABEL_PAPERS }).notNull(),
    /** A roll's label, in millimetres. */
    widthMm: doublePrecision().notNull(),
    heightMm: doublePrecision().notNull(),
    /** An A4 sheet's stickers: how many across and down, the page's margins and the gaps between. */
    sheetColumns: integer().notNull(),
    sheetRows: integer().notNull(),
    /** Above the first row, and as much below the last. */
    sheetMarginTopMm: doublePrecision().notNull(),
    /** Left of the first column, and as much right of the last. */
    sheetMarginSideMm: doublePrecision().notNull(),
    sheetColumnGapMm: doublePrecision().notNull(),
    sheetRowGapMm: doublePrecision().notNull(),
    showName: boolean().notNull(),
    showPrice: boolean().notNull(),
    showCode: boolean().notNull(),
    updatedBy: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check('core_product_label_settings_style_check', inList(table.style, PRODUCT_LABEL_STYLES)),
    check('core_product_label_settings_paper_check', inList(table.paper, PRODUCT_LABEL_PAPERS)),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_product_label_settings_org_id_fkey',
    }).onDelete('cascade'),
  ],
);
