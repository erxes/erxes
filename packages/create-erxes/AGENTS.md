# create-erxes

The plugin CLI, `pnpm create erxes [dir]`. It asks one question first, a new plugin or a migrated
old one, then the name, title and description, and whether to install and `git init`. Every prompt
has a flag (`src/cli.ts`); `-y` takes the defaults.

- `templates/base` is a new plugin; `templates/migrate` is the migration kit laid over it, and its
  `package.json` holds only the scripts and dev dependencies it adds. `src/scaffold.ts` copies a
  layer, fills `__token__`s and renames `_gitignore`-style dotfiles, which npm would drop.
- The templates are not code until the names are filled in, so core's check skips them. The
  generated plugin's own `vp run check` lints them, in the e2e test.
- A plugin takes some files from core unchanged: `tools/check-rls.sql`, `tools/test/no-skips.ts`,
  the quality section of the root `AGENTS.md`, the extensions (`btree_gist`, `pg_trgm`) and tenant
  functions from `packages/db/drizzle` (`api/src/test/core-functions.sql`) and, for its tests only, the functions its code calls
  (`core_publish_event`, `core_record_audit`, `core_live_signal`) with the `core_events` and
  `core_audit_logs` tables they write and `core_api_keys`, where `core_publish_event` checks an
  agent key (`api/src/test/core-calls.sql`),
  and `doctor.config.jsonc` with `ui` as its one project and without core's `ignore` block.
  `scripts/templates.ts` copies them into `dist/templates` at build time, so `templates/` holds no
  copy. Change them in core.
- A plugin lints with `@erxes/lint`'s preset (`packages/lint`). `scripts/templates.ts` fills the
  template's `__lintVersion__`, `__contractVersion__`, `__sdkVersion__` and `__uiVersion__` from
  core's package.json files, so a plugin depends on the `@erxes/lint`, `@erxes/core-contract`,
  `@erxes/plugin-sdk` and `erxes-ui` its CLI was packed with.
- `vp run check` in a generated plugin also runs the shipped escape and docs guards, knip,
  and migration drift. Plugins commit no OpenAPI document: the API generates it at start
  (`/api/openapi/member.json`, `@erxes/plugin-sdk/openapi`) and core's API reference shows it.
- `src/__tests__/e2e.test.ts` packs nothing itself: CI's packages job packs core's packages and
  this one, then runs `vp test run --project create-erxes-e2e` with `CREATE_ERXES_PACKS` set to the
  tarballs. Each flow generates a plugin, points it at the tarballs and runs its `vp run check`,
  `vp run test`, `pnpm check:rls` and `pnpm build`.
