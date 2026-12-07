# MonCream storefront

This standalone application follows the existing prerendered React storefront architecture and uses public MonCream catalog data.

- Install with `corepack pnpm install --frozen-lockfile --ignore-workspace` from this directory.
- Refresh the catalog with `corepack pnpm import:catalog`. It validates the merchant ID, total, unique IDs and each detail page.
- Regenerate cached merchant images with `python scripts/optimize-media.py` and Pillow.
- Run `corepack pnpm lint`, `corepack pnpm typecheck`, and `corepack pnpm build`.

The catalog preserves raw brand IDs. Earlier catalog IDs 4727, 4728 and 4729 are grouped with Khalgai, Maalai & Mooloi and Doctor Una based on the merchant's product names, packaging and named categories. Listings 997779, 401709 and 401663 have no brand ID in the source. Their visible groups follow the merchant's published brand categories, with product names and packaging used as corroboration. Confirm the three missing brand fields with the catalog administrator. Explicit brand and category associations remain independent. The Khalgai Clinic Salon label appears in the merchant's brand directory without a matching product listing.

The source publishes no tracked quantities for the imported catalog. Inventory is explicitly labeled «Нөөц лавлах». Prices follow the published snapshot. The homepage retains every listing through its Load More control.
The three hero campaigns use original MonCream photographs for products 400488, 926079, 742918 and 641380. The Doctor Una slide pairs two actual catalog photographs. The company image and article photography come from the corresponding merchant pages.
