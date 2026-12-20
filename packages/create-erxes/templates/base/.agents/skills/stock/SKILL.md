---
name: stock
description: Products and stock come from core. Use when the plugin sells, receives, counts, transfers, reserves or shows the stock of goods (a till, an order, a minibar, a menu item made of goods, spare parts, a warehouse page), or reads products.
---

Core keeps the product catalog and the stock of every plugin (core's decision 63). A plugin never
keeps its own product table or its own balance table: two balances for one shelf always drift, and
accounting, eCommerce, PMS and the rest must see one number. Odoo works the same way: one
`stock.move` ledger, money in `account.move`.

## Products

- Read them from core: `core.forOrg(orgId).products.lookup({ ids })`, `products.list`, `products.get`
  (scope `products:read`). Keep only the product id on your rows, plus what you must print as it was
  (the name and price on a receipt).
- Follow `core.product.*` events to refresh what you copied; `stockTracking` (`none`, `lot`,
  `serial`) says whether its moves name a lot.

## Places and units

- A place is core's branch and department. Keep no warehouse registry of your own beside them.
- An organisation with one warehouse needs neither: no branch and no department is one place.
  With more than one, each names a branch or a department, and only one may name neither.
- A department is a unit with people and costs. A room or shelf inside a place is a stock location
  (`locationId`), never a new department.
- Counts are in the product's base unit and may have decimals (2.5 kg). Sub-units only show; never
  round a count.

## Moving goods: one document, sent whole

Every record that moves goods (an order, a receipt, a return, a transfer, a count) is one core
stock document. Send it with `core.forOrg(orgId).stockMoves.replace(...)` (scope
`inventories:write`):

- `docType` (your record's kind: `order`, `receipt`, `transfer`) and `docId` (its id).
- `version`: only grows (the record's revision, or the clock in microseconds:
  `select (extract(epoch from clock_timestamp()) * 1000000)::bigint`). The same version again is
  `unchanged`, an older one `stale`, so a retry or a late job never counts twice.
- `lines`: everything the document moves NOW, every time, never a change. An edit sends the new
  lines; a cancel sends `[]`. A line is `productId`, the place (`branchId`, `departmentId`, which is
  how your warehouse, outlet or branch maps to core), optionally `locationId` (a shelf),
  `lotNumber`/`expiresOn` (goods coming in for a `lot` or `serial` product), and the amounts:
  `count` (in above 0, out below), `cost`, `soonIn`, `soonOut` (a reservation).
- Leave the lot out when goods go out: core takes the lots that expire first (skipping expired
  ones) and answers the stored `moves`; keep them if you print or return lots.
- `requireStock: true` when the sale must not oversell (a till, a paid order): core refuses with
  409 `INSUFFICIENT_STOCK` (data: product, place, what was available) and writes nothing.
  Available is on hand less what others reserved. An unpaid order reserves with `soonOut`; its
  next version turns the reservation into the sale (`count`), which always passes.
- Call core outside your database transaction, never inside it: take in core first, then save
  your record; if the save fails, send the document again as saved (core gives the stock back).
  For writes that may not reach core, queue a job in the same transaction that sends the document
  as your saved rows make it, until core answers.
- 409 `SERIAL_IN_STOCK`: a serial number already in stock came in again.

## Places

- A place is a branch and a department of the organisation (`units.list`), either left out. An id
  that is not a branch of the organisation as `branchId`, or not a department as `departmentId`, is
  400 `INVALID_STOCK_PLACE` (data: `field`, `id`).
- No branch and no department is the organisation's single warehouse, for a small business that
  never sets them up. Once a branch or department holds stock, goods coming in must name one:
  `count` or `soonIn` added at the empty place is 409 `EMPTY_STOCK_PLACE`. Goods may still leave
  it, so a transfer moves its stock to a named place. Accounting's vouchers are exempt: core's
  balances follow its ledger. Map every warehouse or outlet of yours to a
  branch or department once the organisation has more than one.
- A branch or department that holds stock or shelves can't be deleted (409 `UNIT_HOLDS_STOCK`).
- With the accounting plugin installed, counts and corrections by hand are made in accounting:
  `productInventories.set` and `increase` from any other plugin are 403
  `STOCK_KEPT_BY_ACCOUNTING`. Your own documents (sales, receipts, transfers) still go through
  `stockMoves.replace`.

## Reading stock

- Balances per place: `productInventories.list` / `remainders` (`remainder`, `soonOut`, `cost`);
  per shelf and lot: `stockMoves.balances`; the moves behind a number: `stockMoves.list`; a balance
  as of a day or one plugin's share: `stockMoves.totals`.
- Follow `core.stock.changed` (per place: `productIds`, `source`, `docType`, `docId`) to refresh
  what you show; never cache a balance as your own truth.

## Money

Stock is quantities. Each record has one writer: you send your own documents to core, and the
same record goes to accounting as a posting (`/v1/postings/upsert`) for its value. Accounting never
moves core stock for a posting, so the goods count once.

- With accounting installed, a count or an opening balance goes through accounting, never
  `productInventories.set` or `increase`, or the goods count twice.
- Without accounting, `set` and `increase` are fine; they still leave moves.

## Tests

Model core in the plugin's fake core (versions, `requireStock`, reservations, lots picked by
expiry) and test through your own API that a sale, an edit, a cancel and a retry leave core's
balance right.
