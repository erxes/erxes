# Saengak storefront

Saengak's standalone React storefront uses the shared storefront pattern and publicly published merchant data. Run `corepack pnpm install --frozen-lockfile --ignore-workspace` from this directory.

- `corepack pnpm import:catalog` refreshes and validates the complete merchant snapshot.
- `python scripts/optimize-media.py` regenerates the cached product WebPs with Pillow.
- `corepack pnpm lint`, `corepack pnpm typecheck`, and `corepack pnpm build` validate the app.
- `corepack pnpm dev` serves the storefront locally.

The covers and campaign gallery use photography from Saengak's published homepage. The PDRN and Luena features use the merchant's product images. The original storefront publishes no article entries or playable video URLs. The education section gives catalog guidance and the gallery links to the merchant's Facebook page.