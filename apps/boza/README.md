# BOZA storefront

This standalone React app prerenders the seven published BOZA products and uses public erxes-ui components.

- Install dependencies with `corepack pnpm install --frozen-lockfile --ignore-workspace`.
- Import the current merchant catalog with `corepack pnpm import:catalog`.
- Regenerate the local WebP gallery with `python scripts/optimize-media.py` and Pillow.
- Verify with `corepack pnpm lint`, `corepack pnpm typecheck`, `corepack pnpm build`, and `node scripts/verify-deployment.mjs`.

The photos come from the live BOZA catalog and About page. The importer preserves all published products and only includes ingredient terms and storage fields that match the verified source. Product names and weights remain as listed. The catalog currently publishes no customer reviews.
