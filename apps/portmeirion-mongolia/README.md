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