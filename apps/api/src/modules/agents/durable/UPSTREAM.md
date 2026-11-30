# Core's pi-durable storage

Ported from [pi-durable-postgres](https://github.com/gscode1/pi-durable-postgres) 0.3.0
(`dist/storage.js`), which is MIT-licensed. `LICENSE` is its license, kept verbatim.

Core keeps the adapter's tables (`core_agent_*`, `packages/db/src/schema/agent.ts`), record
encoding and pi's checks of a batch. It drops the adapter's migrations, its one-owner-per-database
lock and its raw SQL: many storages share the tables by `storage_key` under row level security,
queries go through Drizzle, and a lease in `core_agent_durable_metadata`
(`apps/api/src/modules/agents/storage.ts`) decides which server writes a storage.
