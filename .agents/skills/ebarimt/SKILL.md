---
name: ebarimt
description: Tax a sale through eBarimt, Mongolia's tax receipts, and keep its taxInfo. Use when a plugin sells (orders, deals, POS), issues or records eBarimt receipts, or sends sales to accounting; or when changing apps/api/src/modules/ebarimt, its product rules or groups.
---

eBarimt is a core integration (Settings › Integrations › eBarimt). Each config is a merchant's
PosAPI with its VAT and city tax; product rules and product groups are the organisation's, and
core's receipts follow them (`apps/api/src/modules/ebarimt/productRules.ts`).

## Which config

An organisation keeps one config per merchant or branch, each with its own TIN and PosAPI. The
plugin picks the one a sale goes through:

- **In its settings** (a sales pipeline, a POS, an ecommerce shop): list `ebarimt.configs` (any
  member; plugins `payments:read`), let the member pick one by name, and keep its `id` as
  `ebarimtId`. Never keep the name or TIN: names change and two configs can share a TIN. Left
  empty, the default config issues.
- **On each order**: keep the `ebarimtId` it was taxed with, in its `taxInfo`, and pass it to
  `ebarimt.taxInfo` and to the invoice or payment (`payments.createInvoice`). A config turned off
  answers `EBARIMT_CONFIG_OFF`: show it to the member.
- **Its number**: pass the order's number people know (`#0012`) as `referenceNumber` on the
  invoice or payment, or on `recordReceipt`, with `referenceType` and `referenceId`. Staff find
  its receipts by it in eBarimt's activity.
- Staff see receipts (eBarimt › Activity, `ebarimt.receipts`) with `ebarimt.view`, filtered as any
  erxes list (`views.fields({ recordType: 'ebarimt_receipt' })`); sending one again takes
  `payments.manage`.
- Only `integrations.manage` creates, changes or removes a config; a config that issued receipts
  is turned off, never removed, so a kept `ebarimtId` stays valid.

## The base and its exceptions

A sale is taxed by its config's base; a line keeps only how it differs.

- A config says whether it charges each tax (`hasVat`, `hasCityTax`) apart from its percent:
  checked at 0 % is the tax at a 0 % rate, unchecked is no such tax.
- **VAT.** A config with VAT (`hasVat`): every line carries it, except a line a `vat`
  rule (else the plugin's line `tax`) makes `VAT_FREE` or `VAT_ZERO`, with the tax office's
  `taxCode`. A config without VAT has no VAT exceptions: no line carries VAT.
- **City tax.** A config with city tax (`hasCityTax`): every line still taxed carries
  it, no exceptions. A config without it: a `ctax` rule gives the lines it covers their own
  `ctaxPercent`.
- **Left off.** Any line a `vat` rule (or the line's `tax: 'outside'`) makes `NOT_SEND` goes off
  the receipt and carries neither tax.
- `VAT_FREE`, `VAT_ZERO` and `NOT_SEND` lines carry no city tax.
- **Which rule.** Of each kind, the rule closest to the product decides: one naming the product,
  else one naming the product it is a variant of (`parentId`), else its category's, else the
  nearest category above. A rule on a product covers its variants. Two rules of a kind can't name the same
  product or category for one config (409 `TAKEN`), so an exception is a rule of its own: a
  product rule `VAT_ABLE` inside a VAT-free category, a 0 % `ctax` rule inside a taxed one.
- Product groups only shape the receipt (a main product and its sub product on one line). They
  never change a sale's lines, its stock or what accounting posts. A plugin that sends its own
  receipts lists the active ones (`ebarimt.productGroups` with `isActive`; plugins
  `payments:read`) and pairs its lines as core does (`combineGroups`): in the groups' order,
  only lines taxed alike, the pair taxed as its main product.

## taxInfo, on two levels

A plugin that sells through eBarimt keeps the tax on its own records, so the sale stays taxed as
it was when rules change later, and other plugins read it without asking eBarimt:

1. **The order's `taxInfo`**: `EbarimtTaxInfo` (`packages/contract/src/ebarimtTaxInfo.ts`): the
   config (`ebarimtId`), `hasVat`, `vatPercent`, `hasCtax`, `ctaxPercent`.
2. **Each line's `taxInfo`**: `EbarimtLineTaxInfo`, only on a line that is an exception
   (`taxType`, `taxCode`, `ctaxPercent`); none on a line taxed as the order.

Ask `ebarimt.taxInfo` (scope `payments:read`) with the sale's lines when the sale is made, and
store the answer as it comes: `lines[i]` is line i's exception, or null. A plugin that sends its
own receipts builds them from the same `taxInfo`; once PosAPI answers, it updates the order and
lines from the receipt it issued. Keep `taxInfo` in a jsonb column typed by these schemas, never
an untyped object.

## To accounting

Accounting needs only each line's flags; the detail stays on the plugin's order. A sale goes to
the accounting plugin's postings (its `upsert`, documented in its postings README) with each
line's `hasVat` and `hasCtax` from `taxOfLine(order.taxInfo, line.taxInfo)`
(`@erxes/core-contract`), the function core's receipts tax lines by. Never work them out again
in the plugin: the receipt and the posting then can't differ.

The rule in Settings › Postings names the VAT and city tax rows, their accounts and rates.
