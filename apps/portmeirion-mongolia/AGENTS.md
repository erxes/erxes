# Portmeirion Mongolia storefront

- This standalone application uses the existing React prerender approach and vendored, unmodified public erxes-ui components.
- Keep every public merchant listing and its original IDs, name, imagery, prices, sale windows, category relationships, specifications, variants and published stock. Editorial type, occasion and recipient filters must remain independent of imported merchant categories.
- The importer reads the public Portmeirion shop pages and writes allowlisted catalog and capability metadata. Raw merchant responses, credentials and customer records must never be copied into the project.
- Validate with `corepack pnpm lint`, `corepack pnpm typecheck` and `corepack pnpm build` from the application directory.
- The merchant's published checkout is disabled. Collect only inquiry details, direct account access to the merchant, and keep the verified admin navigation in the README.
