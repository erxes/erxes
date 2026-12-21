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
- Core checks it: an id that is not the organisation's branch as `branchId`, or department as
  `departmentId`, is 400 `INVALID_STOCK_PLACE` (data: `field`, `id`). Once a branch or department
  holds stock, goods added at the empty place are 409 `EMPTY_STOCK_PLACE`; goods may still leave
  it, so a transfer moves its stock to a named place, and a document may give back what it took
  there itself: a sale cancelled or lowered after the move is sent under its own `docId`. A
  return under a new `docId` brings goods in, so it names a branch or department (accounting's
  vouchers are exempt, as core follows its ledger). A branch or department holding stock can't
  be deleted (409 `UNIT_HOLDS_STOCK`).
- A department is a unit with people and costs, never a room or a shelf. Core keeps no shelves or
  bins: a plugin whose work needs them keeps them itself, beside core's count of the place.
- Counts are in the product's base unit and may have decimals (2.5 kg). Sub-units only show; never
  round a count. Core keeps 6 decimal places, so 0.3 − 0.1 − 0.2 leaves exactly 0. A shop that
  sells whole units sells the whole part of what is free (2 of 2.5 kg).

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
  how your warehouse, outlet or branch maps to core), optionally `lotNumber`/`expiresOn` (goods coming in for a `lot` or `serial` product), and the amounts:
  `count` (in above 0, out below), `soonIn`, `soonOut` (a reservation). No money: core keeps
  no cost.
- Leave the lot out when goods go out: core takes the lots that expire first (skipping expired
  ones and those on hold) and answers the stored `moves`; keep them if you print or return lots. A
  new version takes again from the lots the last one took, so an edit never moves an unchanged
  line to other lots. Name a lot going out only to take that lot, expired or held (a write-off, a
  return to the supplier).
- A member puts a lot on hold (a recall, a quality check: `heldAt`, `holdReason`): it stays on
  hand but is not for sale until released. Core announces `core.stock.changed` both ways.
- A lot's expiry and made-on date are set when it first comes in; later lines never change them
  (a member corrects them on the lot, and core announces `core.stock.changed`).
- A `serial` product comes in one whole unit per serial number: without the number, or in part of
  a unit, it is 400 `SERIAL_NUMBER_REQUIRED`.
- `requireStock: true` when the sale must not oversell (a till, a paid order): core refuses with
  409 `INSUFFICIENT_STOCK` (data: product, place, what was available) and writes nothing.
  Available is on hand less what others reserved, expired lots and held lots. An unpaid order
  reserves with `soonOut`; its next version turns the reservation into the sale (`count`), which
  always passes.
- A till never waits long on core: a customer is holding the goods. Call with a short deadline
  (`replace(input, { signal: AbortSignal.timeout(1500) })`). When core answers, follow it,
  `INSUFFICIENT_STOCK` included. When it does not (`@erxes/plugin-sdk`'s
  `coreAnswered` says false for the error), save the sale anyway with its document queued, and let the job
  send it without `requireStock`; core takes stock below 0. When that leaves stock below 0, tell
  the members who manage the place (a notification naming the product, place and shortfall); never
  undo the sale. An online order has no one waiting: keep it strict, and refuse while core is down.
- Call core outside your database transaction, never inside it: take in core first, then save
  your record; if the save fails, send the document again as saved (core gives the stock back).
  For writes that may not reach core, queue a job in the same transaction that sends the document
  as your saved rows make it, until core answers.
- 409 `SERIAL_IN_STOCK`: a serial number already in stock came in again.

## Reading stock

- Balances per place: `productInventories.list` / `remainders` (`remainder`, `soonOut`, and
  `expired` and `held`, on hand but not for sale); per lot: `stockMoves.balances`
  (`expiresOn`, `heldAt`); the moves behind a number or a lot: `stockMoves.list`; a balance
  as of a day or one plugin's share: `stockMoves.totals`. These answer at most 10000 rows; past
  that they refuse (400 `LIMIT_EXCEEDED`) rather than cut the list, so ask for fewer products or
  one place.
- Follow `core.stock.changed` (per place: `productIds`, `source`, `docType`, `docId`) to refresh
  what you show; never cache a balance as your own truth.

## Money

Stock is quantities; core keeps no cost. Each record has one writer: you send your own documents
to core, and the same record goes to accounting as a posting (`/v1/postings/upsert`) for its
value, so what stock is worth is asked of accounting. Accounting never
moves core stock for a posting, so the goods count once.

- With accounting installed, a count or an opening balance goes through accounting, never
  `productInventories.set` or `increase`, or the goods count twice; core refuses them from any
  other plugin (403 `STOCK_KEPT_BY_ACCOUNTING`).
- Without accounting, `set` and `increase` are fine; they still leave moves.
- Counts you kept before core did move in once, and where the two disagree core wins. A product
  core already keeps at the place (another plugin's or a member's moves, 0 too:
  `stockMoves.totals` with `exceptSource` set to your plugin) keeps core's count; only one core has
  nothing of there comes in, as an opening document. With accounting installed, drop the counts:
  its ledger holds the goods.

## Tests

Model core in the plugin's fake core (versions, `requireStock`, reservations, lots picked by
expiry, held lots skipped) and test through your own API that a sale, an edit, a cancel and a
retry leave core's balance right.
