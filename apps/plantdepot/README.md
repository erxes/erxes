# Mandala Plant Depot

The standalone React storefront prerenders the complete public merchant catalog and uses published erxes-ui components.

- Install dependencies with `corepack pnpm install --frozen-lockfile --ignore-workspace`.
- Import the current merchant catalog with `corepack pnpm import:catalog`.
- Regenerate the local WebP gallery with `python scripts/optimize-media.py` and Pillow.
- Run `corepack pnpm lint`, `corepack pnpm typecheck`, `corepack pnpm build`, and `node scripts/verify-deployment.mjs`.

The verified snapshot contains 155 products and 918 merchant image URLs, all cached locally. The catalog preserves the merchant's original names, public price fields, SKUs, photos, product URLs, options and variants. Disabled variants remain visible without a purchase action. Items with no confirmed positive price use a price inquiry. The main brand feature presents LECHUZA, PÖPPELMANN, and Fleur Ami. ARTGLASS remains available in the catalog and brand directory.

## Manual steps

1. **QPay.** The current public Mandala Zochil checkout is disabled and publishes no payment methods. Confirm the authorized merchant tenant and sandbox. In erxes 3.x, open **Payment → Settings → Payment methods** (/payment/settings/methods) to configure the approved QPay method on the intended order channel. Review invoice reference, amount, expiration and verified provider status under **Payment → Invoices** (/payment/invoices). Connect the server-side invoice and callback flow before enabling transaction checkout. Verify pending, failed, cancelled and expired invoices as well as duplicate callbacks. The current storefront prepares an email inquiry.
2. **eBarimt.** In erxes 3.x, open **Mongolian → Settings → eBarimt** (/mongolian/settings/ebarimt) to configure the approved merchant, tax and order channel. In **Mongolian → Put response** (/mongolian/put-response), verify the receipt against a paid sandbox order. Test individual and organization receipts. In a receipt error, keep the paid order and retry with the same order/payment reference. The inquiry records receipt preference. Keep tax identifiers in the authorized receipt flow.
3. **Delivery and order management.** The merchant lists Ulaanbaatar delivery from ₮8,000 and an estimated 2–5 business days. Zone and item volume affect the final fee. The checkout requests the address or offers the published pickup option. Confirm the full zone and size/volume price matrix, pickup rules, status transitions and tracking with Mandala. In erxes 3.x, open **Sales → Settings → POS** (/sales/settings/pos) to identify the authorized store channel. Review actual orders under **Sales → POS → Orders** (/sales/pos/orders). The public merchant order history remains at https://plantdepot.mn/accounts/orders. The authenticated Zochil dashboard was unavailable.
4. **Paid order test.** On the authorized sandbox connected in steps 1–3, choose a priced variant, confirm the applicable delivery fee, generate a QPay invoice, verify provider payment, check the merchant order and reconcile the eBarimt response. Test duplicate, expired, failed, and cancelled notifications. The public browser test stops at the customer-controlled inquiry draft.

## Verification

Run the build and then run the checks below from this directory. The browser check requires the Python Playwright package and Chromium. It validates the full catalog, brand/category/price and stock filters, disabled variants, cart, quantity, delivery and pickup, receipt preference, wishlist, and reduced motion. It opens no mail app and places no order.

- Catalog routes and media: node scripts/verify-deployment.mjs
- Browser check: python -X utf8 scripts/smoke-storefront.py
- Pass a Vercel URL as the first argument to either script to verify the deployed site.

The admin paths above refer to the current erxes 3.x plugin UI. Confirm the deployed merchant tenant and installed business plugins before configuration.
