# Mandala Plant Depot storefront

- This standalone app uses React prerendering and the public erxes-ui components.
- Keep the merchant's original IDs, product routes, names, SKUs, price fields, category and brand relationships, inventory, variants, and photography. Disabled variants stay visible as unavailable. A missing or zero price routes to a price inquiry.
- Use the published delivery policy. Show a starting price only until the store confirms the shipping charge.
- The production merchant checkout currently publishes no active payment method. Requests stay customer-controlled. The verified merchant integration owns payment, order confirmation and receipts.
- Validate with `corepack pnpm lint`, `corepack pnpm typecheck`, `corepack pnpm build`, and `node scripts/verify-deployment.mjs` from this directory.
