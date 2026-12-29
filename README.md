<br>

<p align="center">
 <img src="https://github.com/erxes/erxes/assets/1748857/53a70732-7385-475d-9cb5-efd0ec801db5" alt="erxes logo" width="20%" />
</p>

<p align="center">erxes is an AI-native, source-available enterprise experience OS (XOS) where people work alongside AI assistants, AI agents, and AI employees.</p>

<p align="center">
  <a href="https://erxes.io/">Website</a>
  |
  <a href="https://erxes.io/invest">Invest</a>
  |
  <a href="https://erxes.io/docs/introduction">Docs</a>
  |
  <a href="https://erxes.io/roadmap">Roadmap</a>
  |
  <a href="https://erxes.io/changelog">Changelog</a>
  |
  <a href="https://discord.com/invite/aaGzy3gQK5">Discord</a>
</p>

<p align="center">
  <a href="https://github.com/erxes/erxes/blob/main/LICENSE.md">
    <img alt="License Badge" src="https://img.shields.io/badge/license-AGPLv3-brightgreen">
  </a>
  <a href="https://hub.docker.com/u/erxes">
    <img alt="Docker Pulls" src="https://img.shields.io/docker/pulls/erxes/erxes">
  </a>
  <a href="https://www.npmjs.com/package/@erxes/plugin-sdk">
    <img alt="npm" src="https://img.shields.io/npm/dm/@erxes/plugin-sdk?label=plugin-sdk">
  </a>
  <a href="https://explore.transifex.com/erxes-inc/erxesxos/">
    <img alt="Transifex" src="https://img.shields.io/badge/translations-contribute-brightgreen">
  </a>
</p>

<p align="center">
  <strong>🐘 PostgreSQL</strong> •
  <strong>🔌 Independent plugins</strong> •
  <strong>📜 Contract-first API</strong> •
  <strong>🎨 Module Federation</strong> •
  <strong>🤖 AI agents</strong> •
  <strong>🔒 Self-hosted</strong>
</p>

<p align="center">
 <a href="https://erxes.io" target="_blank" rel="noopener noreferrer"><img src="https://imagedelivery.net/5m26Aj-CutMXPPNacMs_yQ/e2382b5d-cdbf-4365-7238-e79db8cb6000/public" width="100%" alt="erxes: the source available experience management infrastructure">
</a>
</p>

> **This is erxes 4.0**, a rewrite on PostgreSQL with a thin core and independent plugins.
> erxes 3.x (MongoDB, GraphQL Federation, Nx monorepo) is maintained on the
> [`main`](https://github.com/erxes/erxes/tree/main) branch.

Achieving growth and unity within your company is possible with erxes, because it is:

- **100% free & sustainable:** erxes offers a sustainable business model in which both developers and users win. It is the source available software, but even better.
- **100% customizable:** Our plugin-based architecture provides unlimited customization and lets you meet all your needs, no matter how specific they are.
- **100% privacy:** We've designed the erxes platform to retain complete control over your company's sensitive data with no third-party monitoring.
- **100% in control:** You can build any experience you want, where all the channels your business operates on are connected and integrated.

---

## What does erxes mean? How do you pronounce it?

erxes (pronounced 'erk-sis') is a Mongolian word meaning “galaxy”. A galaxy is a system of stars, stellar remnants, interstellar gas, dust, and dark matter bound together by gravity. The word is derived from the Greek galaxias (γαλαξίας), literally 'milky', a reference to the Milky Way galaxy that contains the Solar System. It is branded as “erxes” with all lowercase letters.

erxes - Improving everyday experiences can significantly enhance the quality of life. These small, incremental improvements can lead to substantial benefits and better living. Better living and happier people will have a contagious effect on everything they touch, eventually improving the universe.

## What is erxes?

erxes is a secure, self-hosted, and scalable source available experience management infrastructure that enables SaaS providers and digital marketing agencies/developers to create unique experiences that work for all types of business.

## What's new in 4.0

erxes 3.x was one large system with every product built in. erxes 4.0 splits it in two:

- **A thin core** that holds only what every business shares.
- **Independent plugins**, each in its own repository with its own releases, installed into any
  organisation from Settings › Plugins, the way Atlassian or Shopify apps are.

An organisation runs only the products it needs, all sharing one team and customer directory.
Anyone can build and sell a plugin without forking erxes.

## erxes Core & Plugins

**Core** (this repository): organisations, team members, sign-in, roles and permissions, customers,
companies and leads, products, branches and departments, tags and custom fields, files,
notifications, activity, audit log, events, saved views, automations, broadcasts, payments,
integrations, customer portals, global search and the AI assistant. If only one plugin needs a
feature, it belongs in that plugin.

**Plugins**: choose them from our **<a href="https://erxes.io/marketplace">marketplace</a>**:

- **erxes | Frontline** – Frontline powers your customer-facing teams in one place. Omnichannel conversations, tickets, tasks, all seamless.
- **erxes | Operation** – Keep projects on track with tasks, team resources, and cycle management in one workspace.
- **erxes | Sales** – Deals, pipelines and point of sale.
- **erxes | Content** – Publish anywhere with headless websites, corporate sites, knowledge base and help center tools.
- **erxes | Agents** – AI agents that work on your erxes data, alongside your team. ![EE License Only](https://img.shields.io/badge/license-EE%20Only-orange.svg)
- **erxes | eCommerce** – Online shop, tills, warehouses, bundles and brands. ![EE License Only](https://img.shields.io/badge/license-EE%20Only-orange.svg)
- **erxes | Accounting** – Ledgers, postings, inventory and fixed assets, fed by every plugin that sells. ![EE License Only](https://img.shields.io/badge/license-EE%20Only-orange.svg)
- **erxes | HR & Payroll** – Employees, time and attendance, and payroll with KPI and tax rules. ![EE License Only](https://img.shields.io/badge/license-EE%20Only-orange.svg)
- **erxes | Tourism & Hotels** – Tours, bookings and property management in one place. ![EE License Only](https://img.shields.io/badge/license-EE%20Only-orange.svg)
- **erxes | Industry plugins** – Cargo, auto service, education, restaurants, memberships, events and loans for non-bank financial institutions. ![EE License Only](https://img.shields.io/badge/license-EE%20Only-orange.svg)

## Architecture overview

```
 Browser ── erxes web (React, Module Federation host)
   │            └── plugin UIs load at runtime as remotes
   ▼
 Core API  /core/v1  (REST + OpenAPI, typed by @erxes/core-contract)
   │   identity · customers · products · payments · automations · events · audit
   │
   ├── events (transactional outbox) ──► webhooks · automations · timeline · plugins
   ├── jobs (pg-boss) · live updates (Server-Sent Events)
   ▼
 PostgreSQL  core_* tables, forced row level security per organisation
   ▲
   │   one database role per plugin, its own <plugin>_* tables
 Plugin APIs (own repos, @erxes/plugin-sdk, 15-minute scoped tokens)
```

- **Tenancy is row level security.** Every organisation table has forced RLS; a request runs in one
  transaction for its organisation, and Postgres hides every other organisation's rows.
- **Contract first.** Every endpoint is declared in `packages/contract`; web and plugins call it
  through the typed client.
- **Plugins are isolated.** Each has its own database role with no access to core tables, its own
  scopes granted at install, and short-lived tokens re-checked on every request.
- **Global by default.** Each organisation has a country and a currency. Rules for one country
  (tax receipts, local banks and gateways) are integrations or plugins.

## Quick start

### Run on a server

```sh
cp deploy/.env.example deploy/.env   # passwords, APP_URL, image tags
deploy/make-secrets.sh               # signing key, JWT secret, encryption key
docker compose -f deploy/docker-compose.yml --env-file deploy/.env up -d
```

Images are `erxes/core-api` and `erxes/core-web` on Docker Hub and GHCR. See
[deploy/README.md](deploy/README.md) for TLS, managed Postgres, plugin roles and updates.

### Develop erxes

Prerequisites: **Node.js 26**, **pnpm 11**, **Docker**.

```sh
git clone https://github.com/erxes/erxes.git
cd erxes
pnpm install
vp run doctor        # checks Docker, Node, pnpm, disk and ports, with the fix for each problem
vp run dev:stack up  # Postgres, API and UI for this checkout; prints the URLs and the sign-in
                     # add plugin checkouts to run them too: vp run dev:stack up ../sales-plugin
vp run test          # every test on dev:stack's Postgres
vp run dev:stack down
```

Or run against your own Postgres:

```sh
docker compose up -d                 # Postgres on 127.0.0.1:5434
cp .env.example .env
pnpm dev                             # API http://localhost:3400, UI http://localhost:3500
```

On a new database the UI opens "Initial Configuration Steps": create the organisation and its
owner, and you are signed in. Or from the command line:
`pnpm bootstrap --subdomain acme --name "Acme" --email owner@acme.mn --password '<password>'`.
Set `CORE_SETUP=false` where organisations come from the erxes SaaS service.

## Technology stack

| Layer        | Technologies                                                                         |
| ------------ | ------------------------------------------------------------------------------------ |
| **Backend**  | Node.js 26, TypeScript 7, Express 5, oRPC + zod (REST + OpenAPI), OpenTelemetry      |
| **Database** | PostgreSQL 18, Drizzle ORM, row level security, pg-boss job queue                    |
| **Frontend** | React, Module Federation, Base UI, TailwindCSS, TanStack Query, Jotai                |
| **AI**       | Agent engine, MCP server, your own model provider (Anthropic, OpenAI, OpenRouter, …) |
| **Tooling**  | pnpm 11, Vite+ (oxlint, oxfmt), Playwright with axe, Docker                          |

## Packages

| Package                                                                      | What it is                                                                                   |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| [`@erxes/core-contract`](https://www.npmjs.com/package/@erxes/core-contract) | The core API contract (`/core/v1`) and event schemas, shared by core and plugins             |
| [`@erxes/plugin-sdk`](https://www.npmjs.com/package/@erxes/plugin-sdk)       | For plugin servers: typed core client, automatic tokens, delivery checks, jobs, integrations |
| [`@erxes/ui`](https://www.npmjs.com/package/@erxes/ui)                       | The design system: UI primitives, layout, hooks and shared frontend state                    |
| [`create-erxes`](https://www.npmjs.com/package/create-erxes)                 | Creates a plugin, or moves an erxes 3.x plugin onto 4.0                                      |
| [`@erxes/lint`](https://www.npmjs.com/package/@erxes/lint)                   | The lint rules core and every plugin share                                                   |

4.0 builds of `@erxes/ui`, `@erxes/core-contract` and `@erxes/plugin-sdk` are published under the
`v2-next` tag.

## Creating custom plugins

```sh
pnpm create erxes inventory
```

You get a plugin repository with an Express 5, oRPC and Drizzle API and a React Module Federation
remote that erxes web loads. The first question is a new plugin or a migration of an erxes 3.x
plugin; a migration writes `MIGRATION.md` with one checklist per module.

A plugin registers with core using `pnpm plugin:secret <name>` and sends its manifest (UI, API
address, scopes, permissions, events). Owners install it in Settings › Plugins and grant its
scopes. The generated repo's `AGENTS.md` says how to run and change it.

## 📚 Documentation

- **[AGENTS.md](AGENTS.md)** - How to work in this repository: commands, invariants, quality rules
- **[docs/design.md](docs/design.md)** - The design decisions behind 4.0
- **[docs/porting-map.md](docs/porting-map.md)** - What exists and the erxes 3.x code it replaces
- **[deploy/README.md](deploy/README.md)** - CI, images and running erxes on a server
- **[Official Documentation](https://erxes.io/docs/introduction)** - Complete guides and API references
- **[Roadmap](https://erxes.io/roadmap)** - What's coming next
- **[Changelog](https://erxes.io/changelog)** - Release notes and updates

## Become a partner

Offer your expertise to the world and introduce your community to erxes.
Let’s start growing together. Join our **<a href="https://discord.com/invite/aaGzy3gQK5">Discord</a>**.

## Contributing

Please read our **<a href="https://erxes.io/docs/contribute">contributing guide</a>** and
[AGENTS.md](AGENTS.md) before submitting a Pull Request. `vp run check` and `vp run test` must pass.

## Community support

For general help using erxes, please refer to the erxes documentation. For additional help, you can use one of these channels to ask a question:

- **<a href="https://discord.com/invite/aaGzy3gQK5">Discord</a>** For live discussion with the community
- **<a href="https://github.com/erxes/erxes">GitHub</a>** Bug reports, contributions
- **<a href="https://github.com/erxes/erxes/issues">Feedback section</a>** Roadmap, feature requests & bugs

## Stay updated instantly on social media

- **<a href="https://www.linkedin.com/company/15233488/">LinkedIn</a>**
- **<a href="https://www.facebook.com/erxesHQ">Facebook</a>**
- **<a href="https://www.instagram.com/erxeshq">Instagram</a>**
- **<a href="https://twitter.com/erxesHQ">Twitter</a>**

## License

erxes is licensed under AGPLv3. See the <a href="https://github.com/erxes/erxes/blob/main/LICENSE.md">**LICENSE**</a> file for licensing information.

For the commercial Enterprise license, see the [erxes Enterprise guide](ee/README.md).
