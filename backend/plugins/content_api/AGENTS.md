# `content_api` Plugin Guide

## Identity

- **Plugin:** `content`
- **Project:** `content_api`
- **Layer:** `Backend API`
- **Path:** `backend/plugins/content_api`
- **Last synchronized:** `2026-11-17`

## Scope

### Owns

- CMS websites, posts, translations, categories, tags, pages, menus and custom fields.
- Web Builder websites and pages.
- Tenant-local CMS social delivery snapshots and on-demand Postiz delivery runs.

### Does not own

- Core users, permission storage, Postiz membership/placement, the managed gateway or social provider credentials.
- Frontend routes and presentation.

## Current Capabilities

- Serves CMS and Web Builder GraphQL from the Content plugin on port 3303.
- CMS access respects assigned members, author scope and allowed languages.
- Ordinary published CMS posts can be explicitly shared to Postiz after CMS and Postiz authorization.
- Postiz deliveries run only when a user shares, retries or refreshes (`cmsPostizRefresh`); there is no background timer.
- When a published post is added, edited, unpublished, featured, archived, removed or published by the scheduler, the CMS POSTs `{ event: 'posts.changed', clientPortalId, posts: [{ _id, slug, previousSlug?, status, categoryIds }] }` to the CMS's `revalidateUrl` (Bearer `revalidateSecret`) so its website refreshes at once (`src/modules/cms/utils/siteRevalidate.ts`). Drafts send nothing; failures are retried once and logged, never failing the save.
- Web Builder sites store a site-wide `texts` map: the builder reads it from `getWebDetail` and saves it with `editWeb`, and live sites read it from `cpGetWebDetail`.

## Architecture

| Area            | Path                                      | Responsibility                                      |
| --------------- | ----------------------------------------- | --------------------------------------------------- |
| Runtime         | `src/main.ts`                             | Plugin startup.                                     |
| Models          | `src/connectionResolvers.ts`              | Tenant-scoped models.                               |
| Slug indexes    | `src/modules/cms/db/ensureSlugIndexes.ts` | Replaces legacy tenant-wide slug unique indexes.    |
| Pagination      | `src/modules/cms/utils/pagination.ts`     | Count-free cursor lists and requested-field checks. |
| CMS             | `src/modules/cms`                         | CMS persistence, GraphQL and access rules.          |
| Social delivery | `src/modules/cms/postiz`                  | Signed bridge, delivery queue and triggered runs.   |
| Web Builder     | `src/modules/webbuilder`                  | Websites and page persistence.                      |
| Permissions     | `src/meta/permissions.ts`                 | CMS actions, language grants and default groups.    |

## Contracts

### Provides

- CMS and Web Builder GraphQL through `src/apollo`, including `cmsPostiz*` sharing, validation, refresh and delivery operations.
- `ContentCMS.revalidateUrl` and write-only `ContentCMSInput.revalidateSecret`; queries expose only `ContentCMS.hasRevalidateSecret`.
- `Web.texts: JSON` and `WebInput.texts: JSON`; `getWebDetail`, `cpGetWebDetail` return it, and `editWeb`/`cpEditWeb` accept it.
- `cmsPostsSharePostiz` permission, included in CMS Journalist 1, Journalist 2, Editor and Admin default groups; excluded from CMS Viewer.

### Consumes

- Public `erxes-api-shared` startup, tenant model and permission APIs.
- Core user and permission-group tRPC contracts.
- Agent `postizCms.execute` through signed server-to-server tRPC.

## Data and State

- Tenant models come from `generateModels(subdomain)`.
- CMS records use `clientPortalId` to identify a website.
- Post and tag slugs are unique per website: `cms_posts` `{ slug, clientPortalId }` and `cms_tags` `{ clientPortalId, slug }`. A tenant-wide unique `slug_1` is legacy; `ensureCmsSlugIndexes` drops it once per tenant database on the first post/tag create or update, after the per-site unique index exists.
- Public list indexes: `cms_posts` `{ clientPortalId, status, categoryIds, _id }` and `{ clientPortalId, count }`; `cms_menu_items` `{ clientPortalId, kind, _id }`; `cms_pages` `{ clientPortalId, _id }`; `cms_categories` `{ clientPortalId, status, _id }`. Mongoose builds them per tenant when its models first load.
- `cms_postiz_deliveries` stores immutable snapshots and deterministic request IDs through retries.
- New snapshots include the authenticated request `subdomain`; older records may lack it.
- `webs.texts` is a Mixed field: string values or nested objects. Older webs may lack it.

## Local Invariants

- A site's default language comes from `getCmsDefaultLanguage` in `src/modules/cms/utils/common.ts`: the stored `language`, then the first entry of `languages`. Base document fields hold that language and `Translations` hold the others, so mutations and language permissions must all use it. `content_ui` resolves it the same way.
- When `language` is unset the default is only implied, and older data can hold a row in it. Reads apply a saved row and otherwise use the base fields (`shouldSkipTranslation`). Edits go through `getCmsSaveLanguages`, which writes to that row when one exists and skips any `translations` entry for the saved language, so a save is never masked. Language-filtered reads filter only on an explicit default. Keep all of this scoped to sites with no `language`: on an explicit site a row in the default is stale and stays ignored.
- A settings save on a site with no `language` moves no text. `updateContentCMS` leaves `language` unset when the saved value equals the default computed from the saved `languages`, and stores any other value with no move. `rehomeDefaultLanguageContent` runs only when a stored `language` changes.
- Never declare `unique: true` on a CMS `slug` field; uniqueness is per website only, and every slug lookup must include `clientPortalId`.
- Public cp\* list filters must stay covered by an index whose leading field is `clientPortalId`; one unindexed public list on a large site saturates the shared Mongo primary.
- `getListWithTranslations` counts only when the caller returns `totalCount`; list-only resolvers pass `withTotalCount: false`, and `cpPostList` counts only when the client selects `totalCount`. `cursorPaginateList` must keep the shared `cursorPaginate` ordering and cursor format.
- Sharing is only for ordinary published posts. Recheck CMS assignment, publishing/sharing permissions, author scope and language access before enqueue and dispatch.
- Journalist 2's sharing grant does not grant approval or immediate publication. That role alone still cannot dispatch a share; the existing publish/approve and Postiz membership requirements remain mandatory.
- Never accept browser workspace IDs or Postiz credentials; agent_api owns workspace routing and Postiz membership.
- Signer and delivery runs use existing `JWT_TOKEN_SECRET`. Derive the CMS-purpose key exactly as specified in `CMS_POSTIZ.md`; reject missing/blank JWT. `CMS_POSTIZ_SHARED_SECRET` is ignored.
- Tenant context remains signed and verified even when SaaS tenants share a JWT root.
- Never reintroduce a timer that scans every SaaS tenant; it kept content-api busy with no traffic. `triggerCmsDeliveries` runs only the requesting tenant with its request models, one run per tenant database per process. Share and retry start it without waiting; `cmsPostizRefresh` waits at most 20s (below the gateway timeout). Due jobs that nobody triggers stay pending until the next share, retry or refresh in that tenant.
- Preserve leases, snapshots and request IDs. UNKNOWN means manual review, not permission to publish again.
- Enterprise runs scan the installation database without using a synthetic routing tenant. Dispatch, user lookup and status polling use each saved `subdomain`; no DOMAIN-derived fallback or installation-specific setting is used.
- SaaS runs use the requesting tenant's database and reject snapshots naming another tenant. Legacy SaaS rows can be bound to their database tenant under the claimed lease. Legacy enterprise rows without a tenant become UNKNOWN and require verified operator recovery; never infer ownership from an article URL, user ID or another job.
- Enqueue/retry accepts tenant context only from the server; conflicting saved tenants are rejected. Delivery history excludes records explicitly bound to another tenant while retaining legacy records for recovery visibility.
- Never remove JWT or delivery ledgers to stop/retry CMS work. Coordinate both API versions on rollout/rollback.
- `Web.updateWeb` validates `texts` through `utils/webTexts.ts` and replaces the whole map. Omitted leaves it untouched; `null` clears it. Keys cannot be empty, start with `$` or contain `.`. Values are strings or nested objects at most 5 levels deep, and the map is capped at 512KB. Changes appear in the web activity log.
- Docker's installer stage uses `NODE_OPTIONS=--jitless`, matching agent_api's QEMU workaround. The runtime stage must not inherit it; dependency-install failures must not be swallowed by optional file pruning.

## Validation

- `pnpm nx run content_api:schema:print` - prints this subgraph's SDL to `generated/schema.graphql` (gitignored) offline, for `gateway:schema:compose`.
- `pnpm nx build content_api`
- `node --test backend/plugins/content_api/test/dockerfile.test.cjs`
- `pnpm exec tsc --noEmit -p backend/plugins/content_api/tsconfig.json`
- `pnpm exec jest --config backend/plugins/content_api/jest.postiz.cjs --runInBand`
- `pnpm nx lint content_api`
- No Nx `test` target is defined.
