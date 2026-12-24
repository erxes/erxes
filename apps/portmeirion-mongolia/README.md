# Portmeirion Mongolia storefront

This standalone application follows the existing React storefront architecture with erxes-ui components and prerendered HTML served by Vercel. The original source is [Portmeirion Mongolia](https://portmeirion.mn/).

## Development

- `corepack pnpm install --frozen-lockfile --ignore-workspace`
- `corepack pnpm dev`
- `corepack pnpm lint`
- `corepack pnpm typecheck`
- `corepack pnpm build`

## Catalog

Run `corepack pnpm import:catalog` to refresh the merchant snapshot. Import uses product ID sorting because the default date sort can repeat products across pages with the same timestamp. The importer validates the total, unique IDs, merchant ID and the original detail page for each listing. Names, category IDs, descriptions, prices, sale windows, variants, stock and images remain based on the merchant's data. Collection and lifestyle filters use category ancestry and product names. Unpublished stock displays as «Нөөц лавлах». Prices and stock update when the catalog is reimported and redeployed.

Run `python scripts/optimize-media.py` with Pillow installed after importing to regenerate uncropped WebP images and their manifest. Lifestyle and editorial photography comes from the merchant's collection and article pages. The guide articles are editorial content written for this storefront. Merchant articles and video channel are linked separately.

Wishlist, recently viewed items and cart use browser storage. Customer accounts and order history open on the merchant origin.
## Manual steps

1. **QPay.** The published Zochil checkout at `https://portmeirion.mn/checkout` is disabled and publishes no payment methods. Obtain access to the authorized test merchant and confirm the store's commerce adapter. For erxes, go to **Payment → Settings → Payment methods** (`/payment/settings/methods`), add the QPay method with test credentials and configure it for the actual store channel. Use **Payment → Invoices** (`/payment/invoices`) to verify invoice amount, reference, expiration, and provider-paid status. Configure secrets only on the authorized server. Wire the approved order and payment endpoints before enabling the transaction UI. A return redirect alone cannot confirm a payment.
2. **eBarimt.** In the authorized erxes tenant, go to **Mongolian → Settings → eBarimt** (`/mongolian/settings/ebarimt`). Configure the merchant and tax settings for the intended order channel. Review the provider response under **Mongolian → Put response** (`/mongolian/put-response`). Verify individual and organization receipts against paid test orders. Confirm the organization information required by the provider, and keep it in the authorized receipt flow. Preserve a paid order when receipt issuance fails and retry using the same payment/order reference. The inquiry form only passes the customer's preferred receipt type.
3. **Delivery and order management.** The merchant publishes no delivery zones, fees, or service policy. Obtain the confirmed zones and fees, pickup conditions, customer-facing times, and the merchant's order status mapping. In erxes, identify the authorized store channel under **Sales → Settings → POS** (`/sales/settings/pos`) and verify order records under **Sales → POS → Orders** (`/sales/pos/orders`). If the merchant remains on Zochil, confirm the relevant dashboard path with the store administrator. Its authenticated settings and shipping UI were unavailable for inspection. Use the merchant's published rates and statuses once confirmed. Customers can open order history at `https://portmeirion.mn/accounts/orders`.
4. **Paid test order.** On the authorized sandbox connected in steps 1–3, add a real catalog item, verify the expected delivery charge, generate an invoice, confirm the verified provider status, check the order record and reconcile the eBarimt response. Test declined, cancelled, expired, and duplicate payment notifications. A successful paid test order requires the merchant sandbox and credentials. The public storefront test stops at the customer-controlled inquiry draft.

## Verification

Run `node scripts/verify-deployment.mjs` after building to validate every prerendered product route. Pass a Vercel deployment URL as the first argument to verify public access to the same routes. The storefront keeps payment, order confirmation and receipts behind the merchant's verified transaction flow.


## Homepage gallery and films

The botanical and cobalt ornaments use details from the merchant's Botanic Garden Dragonfly plate (595647) and Blue Italian plate (26876). The mug gallery displays catalog products with their merchant images, current snapshot prices, and original detail routes. The continuous track pauses when off screen, on hover or keyboard focus, and when reduced motion is enabled.

The Films page curates public videos from Portmeirion UK, the official YouTube channel linked by the merchant. The storefront hosts the thumbnails and opens the YouTube player on demand. Every film includes a direct YouTube link.
