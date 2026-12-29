# MIGUN storefront

- This standalone application prerenders the React storefront and uses public erxes-ui components.
- Keep all public merchant IDs, names, SKUs, source prices, category relationships, sizing references, color variants, inventory visibility, and original imagery. Unconfirmed pricing stays out of checkout totals.
- Treat description-based sizes as order preferences. A color with tracked zero stock remains visible in the custom inquiry and stays ineligible for cart purchase.
- The merchant checkout is disabled. Collect only customer-controlled inquiry details and rely on verified merchant services for invoices, order creation, and receipts.
- Validate with `corepack pnpm lint`, `corepack pnpm typecheck`, `corepack pnpm build`, and `node scripts/verify-deployment.mjs` from this directory.