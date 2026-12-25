# __title__

__description__

An erxes plugin for the new core (Postgres). `api/` is the API: Express 5,
oRPC and Drizzle. `ui/` is the Module Federation remote web loads. Read the
`AGENTS.md` in the folder you edit. `api/src/modules/items` and
`ui/src/modules/items` are the reference feature: copy their shape for a new one.

<!-- quality:start -->
<!-- quality:end -->

## This repo

- `vp run check` runs the escape guard, format, lint, types, React Doctor on `ui/`
  (`doctor.config.jsonc`), knip, the docs guard and `pnpm check:generated`, which
  compares the migrations with the schema. `pnpm exec react-doctor why <file:line>`,
  run in `ui/`, explains a React Doctor hit.
- Other gates: `vp run test` on real Postgres via `DATA_TEST_URL`,
  `pnpm check:rls`, `pnpm build`. `vp run fix` formats and fixes lint.
- CI is core's reusable plugin workflow, which `.github/workflows/ci.yml` calls. It runs the gates
  above, the image and its scan, and decides the rest from this repo's files.
- Core finds the plugin by these names, so they stay fixed: plugin `__id__`,
  remote `__id___ui` exposing `./config` and `./__id__`, pages under `/__id__/*`.
- Every table, index and constraint starts with `__id___`, and every table has
  `org_id` with forced row-level security, or is listed in `tools/no-org-id.sql`
  with the reason. Core and other plugins share the database. [pnpm check:rls]
- The lint rules are `@erxes/lint`'s preset (`vite.config.ts`). It,
  `tools/test/no-skips.ts` and `tools/check-rls.sql` come from core unchanged, as
  does the quality section above. Change them in core.
- The API reaches core through `@erxes/plugin-sdk` (`api/src/core.ts`), the UI
  through `@erxes/core-contract/client` with the member's session. Neither reads
  `core_*` tables or imports core's app code.
- Members are signed in by core: the UI sends a session token, the API checks it
  with `verifyPluginSession`; another plugin reading for an organisation sends a
  call token, checked with `verifyPluginCall`. The same procedures are REST at `/api/v1` for
  scripts, which get the token from core with an API key; `/api/openapi/member.json`
  documents them (`pluginOpenApi`), and core's Settings › Developer › API reference
  shows it. The assistant finds and calls those member routes as the member, with no
  step in between, so check the member's permission in every procedure. One that takes
  or returns a credential is never offered. Give a read `method: 'GET'`: after any other
  call web reads the page's data again. Routes for employees in the plugin's own app, customers or a portal's server get
  their own document with that `audience`, listed in the manifest's `api.docs`. Renaming a procedure breaks those scripts. A caller outside erxes (a webhook) reaches a path
  the manifest's `publicPaths` lists through core, which names the organisation:
  check it with `verifyPublicCall` (`@erxes/plugin-sdk`'s overview has the route).
- Skills in `.agents/skills/`: `endpoint` for a procedure, `schema-change` for a
  table or column, `ui-patterns` for any page (lists, filters, forms, record
  details look like core's), `stock` for products and anything that moves goods, `verify`
  before calling a change done.__migrationSkill__
- Products and stock are core's: read products from core, send every record that moves goods
  to core's `stockMoves.replace`, and never keep a product or balance table of your own.
- What core promises plugins, and what counts as a breaking change, is core's
  `plugin-contract` skill (erxes repo, branch `postgre`).
