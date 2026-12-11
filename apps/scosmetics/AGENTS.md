# S cosmetics storefront

- This standalone app uses React prerendering and the public erxes-ui components.
- Keep the merchant's IDs, names, prices, sales dates, image galleries, variants, stock and categories. Explicit merchant brand assignments take precedence over verified brand-category mappings.
- The storefront supports a customer-controlled order inquiry while the public payment methods are disabled. The merchant owns billing, the final delivery charge, order confirmation and receipts.
- Validate with `corepack pnpm lint`, `corepack pnpm typecheck`, `corepack pnpm build`, and `node scripts/verify-deployment.mjs`.
