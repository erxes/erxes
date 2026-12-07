# BOZA storefront

This standalone React app prerenders the seven published BOZA products and uses public erxes-ui components.

- Install dependencies with `corepack pnpm install --frozen-lockfile --ignore-workspace`.
- Import the current merchant catalog with `corepack pnpm import:catalog`.
- Regenerate the local WebP gallery with `python scripts/optimize-media.py` and Pillow.
- Verify with `corepack pnpm lint`, `corepack pnpm typecheck`, `corepack pnpm build`, and `node scripts/verify-deployment.mjs`.

The photos come from the live BOZA catalog and About page. The importer preserves all published products and only includes ingredient terms and storage fields that match the verified source. Product names and weights remain as listed. The catalog currently publishes no customer reviews.

## Manual steps

1. **QPay.** BOZA's public Zochil checkout and its listed qpay2 method are disabled. The storefront prepares a customer-controlled order email. Confirm the authorized merchant tenant and sandbox. In erxes 3.x, configure the approved provider in **Payment → Settings → Payment methods** (/payment/settings/methods). Review the merchant invoice, amount, expiration and verified provider status under **Payment → Invoices** (/payment/invoices). Connect the server-side invoice and callback flow and verify failed, cancelled, expired and duplicate events before enabling payments.
2. **eBarimt.** In erxes 3.x, configure the approved merchant, tax account and order channel at **Mongolian → Settings → eBarimt** (/mongolian/settings/ebarimt). Use **Mongolian → Put response** (/mongolian/put-response) to verify actual receipts from paid sandbox orders. Verify individual and organization receipt flows. Keep tax IDs in the authorized receipt integration and retry receipt errors against the same paid transaction. The inquiry records receipt preference.
3. **Delivery and order management.** The original Ulaanbaatar cart adds ₮8,000 to subtotals below ₮57,600. The new inquiry uses the same calculation as an estimate and shows BOZA's published delivery schedule. Confirm the full zone list, final fee rules including threshold equality, and order states with the business. Identify the authorized channel under **Sales → Settings → POS** (/sales/settings/pos) and verify orders under **Sales → POS → Orders** (/sales/pos/orders). Existing order history opens at https://bozamongolia.zochil.shop/accounts/orders.
