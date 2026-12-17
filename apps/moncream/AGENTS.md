# MonCream storefront

- This standalone application prerenders the React storefront and uses the existing public erxes-ui components.
- Keep the full public merchant catalog, original IDs, product names, prices, imagery, descriptions, categories and stock visibility. Keep raw brand IDs separate from the verified storefront brand grouping. Missing or ambiguous assignments need a review record.
- Use only published merchant imagery and content. Keep transactional actions dependent on verified merchant services.
- Validate with `corepack pnpm lint`, `corepack pnpm typecheck`, `corepack pnpm build`, and `node scripts/verify-deployment.mjs` from this directory.