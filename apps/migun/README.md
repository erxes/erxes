# MIGUN storefront

This standalone application uses the existing React prerendered storefront pattern and public MIGUN product data.

- Install dependencies with `corepack pnpm install --frozen-lockfile --ignore-workspace` from this directory.
- Refresh the catalog with `corepack pnpm import:catalog`. It validates the merchant, total, unique IDs and each original detail page.
- Regenerate cached merchant images with `python scripts/optimize-media.py` and Pillow.
- Validate with `corepack pnpm lint`, `corepack pnpm typecheck`, and `corepack pnpm build`.

The catalog preserves original product names, SKUs, category IDs, published color variants and photos. The 70 listings with source prices of ₮0–₮23 require manual price confirmation. Those numbers remain in the snapshot for review. Several match design numbers in the source SKUs. The VLF listing with ID 656766 publishes ₮60,000. Its source title and SKU differ, so both remain visible as published. An empty inventory value displays as requiring confirmation. Zero-tracked variants stay visible for custom inquiries. A stated S–XXL description range can be selected as an order preference. The merchant publishes no size-specific stock.

Category filters use named merchant categories and map earlier IDs to those categories where the source listing names and relationships establish the link. The published workwear category has no catalog products, so it remains accessible as a custom inquiry.

Homepage photography comes from MIGUN's published campaign banners. Garment colors, designs and logos remain as photographed. The custom teamwear inquiry prepares a user-controlled email draft with the product and preferences where provided.

## Manual steps

1. **QPay.** MIGUN's published Zochil checkout is disabled and publishes no payment methods. Confirm an authorized sandbox and the merchant's storefront contract. In erxes 3.x, open **Payment → Settings → Payment methods** (`/payment/settings/methods`) and configure QPay for the intended order channel. Review invoice reference, amount, expiration and verified provider status under **Payment → Invoices** (`/payment/invoices`). Keep credentials server-side. Connect the verified invoice and callback flow before enabling transaction checkout.
2. **eBarimt.** In erxes 3.x, open **Mongolian → Settings → eBarimt** (`/mongolian/settings/ebarimt`) to configure the approved merchant, tax and order-channel settings. Verify actual receipts under **Mongolian → Put response** (`/mongolian/put-response`). Verify individual and organization receipts against paid sandbox orders. Retain the paid order on receipt error and retry with the same order/payment reference. The inquiry records receipt preference. Tax identifiers stay in the authorized receipt flow.
3. **Delivery and order management.** MIGUN's published terms state 24–72 hours for Ulaanbaatar and cargo or postal delivery for provinces. The current storefront publishes no numeric delivery rates. Confirm fees, coverage and order status rules with the business. In erxes 3.x, open **Sales → Settings → POS** (`/sales/settings/pos`) to identify the authorized store channel and **Sales → POS → Orders** (`/sales/pos/orders`) to review actual orders. The authenticated Zochil dashboard was unavailable. Existing order history opens at `https://migun.mn/accounts/orders`.
4. **Paid order test.** On the authorized sandbox connected in steps 1–3, choose a verified product, verify fulfillment charges, generate an invoice, confirm verified payment, check the merchant order and reconcile the eBarimt response. Test duplicate, expired, failed, and cancelled notifications. The public browser test stops at the customer-controlled inquiry draft.

These paths refer to the current erxes 3.x plugin UI. Confirm the deployed merchant tenant and installed business plugins before configuration.

## Verification

Run `node scripts/verify-deployment.mjs` after building to validate every product route and image reference. Pass a Vercel URL as the first argument to verify public access. Tests exercise color and size selection, the custom quote form, cart and checkout inquiry. They leave the draft for the customer to send.
