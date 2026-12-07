# S cosmetics storefront

This standalone application prerenders the public S cosmetics catalog and uses published erxes-ui components.

- Install dependencies with `corepack pnpm install --frozen-lockfile --ignore-workspace`.
- Import the current merchant catalog with `corepack pnpm import:catalog`.
- Regenerate product thumbnails with `python scripts/optimize-media.py` and Pillow.
- Validate with `corepack pnpm lint`, `corepack pnpm typecheck`, `corepack pnpm build`, and `node scripts/verify-deployment.mjs`.

The snapshot contains 693 products, 30 categories, 14 brand collections, and 27 listings with variants. The catalog uses vendor names and prices as published. The bestseller carousel uses published verified-order counts. The source currently publishes no active discounts or customer reviews. Product detail pages preserve the original image galleries, descriptions, specifications, inventory and options. When a listing lacks an explicit brand ID, use the matching merchant brand category or an unambiguous product name. INTO YOU is an existing merchant category, so its collection uses product photography and a text name when a logo is unavailable.

## Manual steps

1. **QPay.** S cosmetics' public Zochil checkout, qpay2 and StorePay methods are disabled. The storefront prepares a customer-controlled order email. Confirm the authorized tenant and sandbox. Configure the approved method under **Payment → Settings → Payment methods** (/payment/settings/methods). Review merchant invoices, amounts, expiration and verified provider status under **Payment → Invoices** (/payment/invoices). Connect the server-side invoice and callback flow and verify failed, cancelled, expired and duplicate events before enabling payment.
2. **eBarimt.** In erxes 3.x, configure the approved merchant, tax account and order channel at **Mongolian → Settings → eBarimt** (/mongolian/settings/ebarimt). Use **Mongolian → Put response** (/mongolian/put-response) to verify actual receipts from paid sandbox orders. Verify individual and organization receipt flows. Keep tax IDs in the authorized receipt integration and retry receipt errors against the same paid transaction. The inquiry records receipt preference.
3. **Delivery and order management.** The merchant publishes Ulaanbaatar delivery and an estimated 24–48 hours. The terms say ₮7,000 and the configured city option says ₮8,000 with a ₮400,000 threshold. Confirm the final rate, threshold, applicable zones and order states. The storefront keeps delivery charges pending merchant confirmation. Identify the authorized channel under **Sales → Settings → POS** (/sales/settings/pos) and verify orders under **Sales → POS → Orders** (/sales/pos/orders). Existing order history opens at https://scosmetics.mn/accounts/orders.
4. **Paid order test.** On the authorized sandbox connected in steps 1–3, choose a stocked variation, confirm a delivery charge, generate an invoice, verify provider payment, check the merchant order and reconcile the eBarimt response. Test duplicate, expired, failed, and cancelled notifications. The public browser test stops at the inquiry draft.

## Verification

Run the build and the scripts below from this directory. The browser test requires Python Playwright and Chromium. It checks brand pages, the bestseller carousel, search, price and category filters, quick view, variant selection, cart, delivery inquiry, receipt preference, and responsive navigation. It leaves the inquiry draft for the customer to send.

- Product routes and media: node scripts/verify-deployment.mjs
- Browser check: python -X utf8 scripts/smoke-storefront.py
- Pass a Vercel URL as the first argument to either script to verify a deployment.
