# Mandala Plant Depot

The standalone React storefront prerenders the complete public merchant catalog and uses published erxes-ui components.

- Install dependencies with `corepack pnpm install --frozen-lockfile --ignore-workspace`.
- Import the current merchant catalog with `corepack pnpm import:catalog`.
- Regenerate the local WebP gallery with `python scripts/optimize-media.py` and Pillow.
- Run `corepack pnpm lint`, `corepack pnpm typecheck`, `corepack pnpm build`, and `node scripts/verify-deployment.mjs`.

The catalog preserves the merchant's original names, price fields, SKUs, photos, product URLs, options and variants. Disabled variants remain visible without a purchase action. Items with no confirmed positive price use a price inquiry. The main brand feature presents LECHUZA, PÖPPELMANN, and Fleur Ami. ARTGLASS remains available in the catalog and brand directory.
