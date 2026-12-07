# MonCream storefront

This standalone application follows the existing prerendered React storefront architecture and uses public MonCream catalog data.

- Install with `corepack pnpm install --frozen-lockfile --ignore-workspace` from this directory.
- Refresh the catalog with `corepack pnpm import:catalog`. It validates the merchant ID, total, unique IDs and each detail page.
- Regenerate cached merchant images with `python scripts/optimize-media.py` and Pillow.
- Run `corepack pnpm lint`, `corepack pnpm typecheck`, and `corepack pnpm build`.

The catalog preserves raw brand IDs. Earlier catalog IDs 4727, 4728 and 4729 are grouped with Khalgai, Maalai & Mooloi and Doctor Una based on the merchant's product names, packaging and named categories. Listings 997779, 401709 and 401663 have no brand ID in the source. Their visible groups follow the merchant's published brand categories, with product names and packaging used as corroboration. Confirm the three missing brand fields with the catalog administrator. Explicit brand and category associations remain independent. The Khalgai Clinic Salon label appears in the merchant's brand directory without a matching product listing.

The source publishes no tracked quantities for the imported catalog. Inventory is explicitly labeled «Нөөц лавлах». Prices follow the published snapshot. The homepage retains every listing through its Load More control.
The three hero campaigns use original MonCream photographs for products 400488, 926079, and 764042. The company image and article photography come from the corresponding merchant pages.


## Manual steps

1. **QPay.** MonCream's published Zochil checkout and QPay 2 method are disabled. Obtain the authorized merchant sandbox and storefront payment contract. In erxes 3.x, open **Payment → Settings → Payment methods** (`/payment/settings/methods`) and configure QPay for the approved channel. Use **Payment → Invoices** (`/payment/invoices`) to verify the invoice amount, reference, expiration and provider-paid status. Keep credentials server-side. Connect the verified invoice and callback flow before enabling transaction checkout.
2. **eBarimt.** In erxes 3.x, open **Mongolian → Settings → eBarimt** (`/mongolian/settings/ebarimt`) to configure the merchant and tax settings for the intended channel. Review issued receipts under **Mongolian → Put response** (`/mongolian/put-response`). Verify individual and organization receipts against paid sandbox orders. Retain the paid order on receipt error and retry with the same order/payment reference. The inquiry records receipt preference. Tax identifiers stay in the authorized receipt flow.
3. **Delivery and order management.** MonCream publishes one city zone at ₮6,000, a 24–48 hour delivery window after confirmation, and confirmation after full payment. Existing return terms remain sourced from the merchant. Confirm street-level coverage, order statuses and changes with the business. In erxes 3.x, open **Sales → Settings → POS** (`/sales/settings/pos`) to identify the authorized store channel and **Sales → POS → Orders** (`/sales/pos/orders`) to view real orders. The authenticated Zochil dashboard was unavailable. Existing order history opens at `https://moncream.mn/accounts/orders`.
4. **Paid order test.** On the authorized sandbox connected in steps 1–3, verify the delivery amount, generate an invoice, confirm the verified provider status, check the order record and reconcile the eBarimt response. Test duplicate, cancelled, expired and failed notifications. The public storefront test stops at the customer-controlled inquiry draft.

The erxes admin paths refer to the existing erxes 3.x plugin UI. Confirm the actual tenant and deployed business plugins before configuration.

## Verification

Run `node scripts/verify-deployment.mjs` after building to validate all catalog routes and image references. Pass a Vercel URL as the first argument to verify public access to the same routes. The public test does not send an inquiry or create a payment, order, or receipt.
