# Saengak storefront

Saengak's standalone React storefront uses the shared storefront pattern and publicly published merchant data. Run `corepack pnpm install --frozen-lockfile --ignore-workspace` from this directory.

- `corepack pnpm import:catalog` refreshes and validates the complete merchant snapshot.
- `python scripts/optimize-media.py` regenerates the cached product WebPs with Pillow.
- `corepack pnpm lint`, `corepack pnpm typecheck`, and `corepack pnpm build` validate the app.
- `corepack pnpm dev` serves the storefront locally.

The covers and campaign gallery use photography from Saengak's published homepage. The PDRN and Luena features use the merchant's product images. The original storefront publishes no article entries or playable video URLs. The education section gives catalog guidance and the gallery links to the merchant's Facebook page.

## Manual steps

1. **QPay.** Saengak's Zochil checkout and QPay 2 method both publish a disabled status. Confirm the authorized merchant sandbox and storefront payment contract. In erxes 3.x, open **Payment → Settings → Payment methods** (`/payment/settings/methods`) and configure the QPay method for the intended channel. Use **Payment → Invoices** (`/payment/invoices`) to verify amount, invoice reference, paid status and expiration. Keep credentials server-side. Connect the verified server-side invoice and callback flow before enabling transaction checkout.
2. **eBarimt.** In erxes 3.x, open **Mongolian → Settings → eBarimt** (`/mongolian/settings/ebarimt`) to configure the approved merchant, tax and order-channel settings. Use **Mongolian → Put response** (`/mongolian/put-response`) to reconcile receipts. Confirm individual and organization receipts against verified paid sandbox orders. Retain the order on a receipt error and retry with the same order/payment reference. The inquiry only records receipt preference. Tax identifiers stay in the authorized receipt flow.
3. **Delivery and order management.** The merchant publishes one Ulaanbaatar delivery option at ₮6,500. Confirm street-level coverage, fulfillment times, additional zones, and status rules with the store. In erxes 3.x, identify the authorized store channel under **Sales → Settings → POS** (`/sales/settings/pos`) and verify real order records under **Sales → POS → Orders** (`/sales/pos/orders`). Zochil dashboard navigation requires the merchant's authenticated access. Customers open existing order history at `https://saengak.mn/accounts/orders`. The current checkout prepares an inquiry with the selected zone and address.
4. **Paid order test.** Connect the authorized test merchant, verify the expected delivery charge, generate an invoice, confirm the verified provider status, check the merchant order record, and reconcile the eBarimt response. Test duplicate, failed, cancelled and expired notifications. The public storefront test stops at the inquiry draft while the merchant checkout is disabled.

The paths above describe the existing erxes 3.x plugin UI. The default `postgre` branch hosts the standalone storefront and uses external business plugins. Confirm the deployed tenant and installed plugin versions before configuring them.

## Verification

Run `node scripts/verify-deployment.mjs` after building to validate all catalog routes and image references. Pass a Vercel URL as the first argument to verify public access to the same routes. The public test never sends an inquiry or creates a payment, order, or receipt.
