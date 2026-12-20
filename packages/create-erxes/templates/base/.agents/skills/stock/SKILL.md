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

## Reading stock

- Balances per place: `productInventories.list` / `remainders` (`remainder`, `soonOut`, `cost`);
  per shelf and lot: `stockMoves.balances`; the moves behind a number: `stockMoves.list`; a balance
  as of a day or one plugin's share: `stockMoves.totals`.
- Follow `core.stock.changed` (per place: `productIds`, `source`, `docType`, `docId`) to refresh
  what you show; never cache a balance as your own truth.

## Money

Stock is quantities. The value goes to accounting as postings (`/v1/postings/upsert`); a posting
for goods whose stock you already sent to core says `keepsStock: true`, so accounting does not move
them a second time.

## Tests

Model core in the plugin's fake core (versions, `requireStock`, reservations, lots picked by
expiry) and test through your own API that a sale, an edit, a cancel and a retry leave core's
balance right.
