# @erxes/core-contract

The `/core/v1` API contract (zod 4 + `@orpc/contract`) and event schemas. Core implements it,
web and plugins call it with a typed client, and the OpenAPI document core serves at
`/core/v1/openapi.json` describes it for everyone else.

Types flow one way: the Drizzle table (`@erxes/core-db/schema`) → drizzle-zod → these schemas →
the oRPC router and the OpenAPI document → `@orpc/tanstack-query` in web. Renaming a column fails
the type check in the contract, the services and web. Clients take only the types from that
chain: at runtime they pass `coreRoutes` (`routes.json`) to `OpenAPILink` and import values from
`src/values.ts`, so a browser never loads a table or drizzle.

- `src/<domain>.ts` has the domain's schemas and its `<domain>Contract`; `src/coreContract.ts`
  assembles `coreContract`, and `src/index.ts` re-exports every module.
- `src/values.ts` has what browsers use at runtime and builds on no table: `CORE_API_PREFIX`, the
  z.enums a UI lists, `RoleKey`, `NewPassword`. A value a UI imports goes here, or in another module
  with no table import (`common.ts`, `money.ts`).
- `src/common.ts` has `Id`, `IdList`, `CursorQuery`, `cursorPageOf`, `isoDate`. `src/events.ts`
  has the event schemas plugins publish. The `/core/v1/stream` messages are Server-Sent Events
  outside the router: `StreamTopic` and `StreamChanged` in `src/stream.ts` name what changed. A table
  trigger sends a topic with `core_live_topic`, `apps/api/src/modules/live/stream.http.ts` passes
  it on, and a web query that shows it lists it with `liveOptions` (`apps/web/src/lib/live.ts`).
- `routes.json` comes from `pnpm openapi`. The OpenAPI document is generated, never committed:
  `pnpm openapi <file>` also writes it to `<file>`.
- The package has no import-time side effects (`sideEffects: false` in its package.json).

## Rules

- A procedure is `base.route({ method, path, successStatus?, summary, description? })`, `.input()`
  and `.output()`, where the module's `base` is `oc.errors({ ...COMMON_ERRORS, ...its own })`. Every
  code, with its status and `data` schema, lives once in `ERRORS` (`src/errors.ts`, which spreads
  products' and stock's from `src/productErrors.ts`); a new failure
  gets a new code there. Paths are relative to `/core/v1`. Input is one object: path params, query
  and body merged (`{ id, ...changes }`). The summary is a short title that starts with a verb
  (`Add a product`), shown in API key pickers and the assistant's API search (lint
  `core/route-docs`). The description, also required, says the rest, including when the procedure's own codes
  answer (`409 TAKEN when the name is taken`).
- List queries extend `CursorQuery` and answer `cursorPageOf(Row)`.
- A schema that mirrors a table starts from the table. Copy `src/tags.ts`:
  - Output: `createSelectSchema(table, refinements).pick({ ... })`, then `.extend({ ... })` for
    computed fields. Pick every column by name, so a new column (a hash, a secret, `orgId`) stays
    private until someone picks it. Services return the row as it is: the schema drops the rest.
  - Timestamps in an output are `isoDate`, a codec from the row's `Date` to an ISO string
    (`isoDate().nullable()` in a hand-written `z.object`). The handler returns the `Date`, clients
    and the OpenAPI document see `string`/`date-time`. Inputs, and code that parses JSON from the wire
    (the plugin SDK's `DeliveredEvent`), use `z.iso.datetime()`, so an output schema with
    `isoDate` never goes inside an input.
  - Input: `createUpdateSchema(table, rules).pick({ ... })`; create adds `.required({ name: true })`,
    update `.extend({ id: Id })`. Not `createInsertSchema` with refinements: drizzle-zod 0.8.3 types
    a refined optional column as required.
  - A refinement (`(name) => name.trim().min(1)`, `isoDate`) keeps the column's nullability; a
    schema value (`Id`) replaces it, so add `.nullable()` or `.optional()` yourself. Integers are
    `() => z.int()`, jsonb columns their real shape, enums `z.enum(CONTENT_TYPES)` from `@erxes/core-db/enums`.
    A new list goes into `enums.ts` first: lint fails a `z.enum` with the values written out.
- Before you edit the contract, write the document with `pnpm openapi .scratch/openapi.before.json`;
  after, write `.scratch/openapi.json` and read the diff: zero difference unless the API is meant to
  change (properties moving within an object don't count). A change plugins see follows
  `.agents/skills/plugin-contract/SKILL.md`.
