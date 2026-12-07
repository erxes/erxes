# S cosmetics storefront

This standalone application prerenders the public S cosmetics catalog and uses published erxes-ui components.

- Install dependencies with `corepack pnpm install --frozen-lockfile --ignore-workspace`.
- Import the current merchant catalog with `corepack pnpm import:catalog`.
- Regenerate product thumbnails with `python scripts/optimize-media.py` and Pillow.
- Validate with `corepack pnpm lint`, `corepack pnpm typecheck`, `corepack pnpm build`, and `node scripts/verify-deployment.mjs`.

The catalog uses vendor names and prices as published. Product detail pages preserve the original image galleries, descriptions, specifications, inventory and options. When a listing lacks an explicit brand ID, use the matching merchant brand category or an unambiguous product name. INTO YOU is an existing merchant category, so its collection uses product photography and a text name when a logo is unavailable.

## Manual steps

1. **QPay.** S cosmetics' public Zochil checkout, qpay2 and StorePay methods are disabled. The storefront prepares a customer-controlled order email. Confirm the authorized tenant and sandbox. Configure the approved method under **Payment → Settings → Payment methods** (/payment/settings/methods). Review merchant invoices, amounts, expiration and verified provider status under **Payment → Invoices** (/payment/invoices). Connect the server-side invoice and callback flow and verify failed, cancelled, expired and duplicate events before enabling payment.
