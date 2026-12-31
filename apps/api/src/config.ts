import { env } from './env';
import { ERXES_LICENSE_KEYS } from './modules/license/keys';

const isProduction = env.NODE_ENV === 'production';
const dataUrl = env.DATA_URL ?? 'postgres://erxes:erxes_local_dev@127.0.0.1:5434/erxes';

/**
 * Where to LISTEN for live updates: a connection that stays open (Postgres
 * directly, or Supabase's session pooler on 5432). A transaction pooler
 * (Supabase 6543, PgBouncer in transaction mode) can't deliver notifications,
 * so for Supabase the session pooler on the same host is used.
 */
const listenUrl = (): string | undefined => {
  if (env.DATA_LISTEN_URL) {
    return env.DATA_LISTEN_URL === 'off' ? undefined : env.DATA_LISTEN_URL;
  }

  if (!URL.canParse(dataUrl)) return undefined;

  const url = new URL(dataUrl);

  if (url.port === '6543') {
    if (!url.hostname.endsWith('.pooler.supabase.com')) return undefined;

    url.port = '5432';
  }

  return url.toString();
};

const assistantEndpoints: Partial<Record<string, string>> = {
  openai: env.ASSISTANT_OPENAI_URL,
  anthropic: env.ASSISTANT_ANTHROPIC_URL,
  openrouter: env.ASSISTANT_OPENROUTER_URL,
  trustedrouter: env.ASSISTANT_TRUSTEDROUTER_URL,
  kimi: env.ASSISTANT_KIMI_URL,
  'kimi-code': env.ASSISTANT_KIMI_CODE_URL,
  grok: env.ASSISTANT_GROK_URL,
  erxes: env.ASSISTANT_ERXES_URL,
  typesafe: env.ASSISTANT_TYPESAFE_URL,
};

const oauthApps: Record<string, { clientId: string; clientSecret: string }> = {
  ...env.INTEGRATION_OAUTH_APPS,
  ...(env.META_APP_ID && env.META_APP_SECRET
    ? { facebook: { clientId: env.META_APP_ID, clientSecret: env.META_APP_SECRET } }
    : {}),
};

const githubApp =
  env.GITHUB_APP_ID &&
  env.GITHUB_APP_SLUG &&
  env.GITHUB_APP_PRIVATE_KEY &&
  env.GITHUB_APP_CLIENT_ID &&
  env.GITHUB_APP_CLIENT_SECRET
    ? {
        id: env.GITHUB_APP_ID,
        slug: env.GITHUB_APP_SLUG,
        privateKey: env.GITHUB_APP_PRIVATE_KEY,
        clientId: env.GITHUB_APP_CLIENT_ID,
        clientSecret: env.GITHUB_APP_CLIENT_SECRET,
      }
    : null;

/** SES's API for its domains: the region's own endpoint unless `endpoint` is set. */
const sesApi: { endpoint?: string } = {};

export const config = {
  assistantFirebaseCredentials: env.ASSISTANT_FIREBASE_CREDENTIALS,
  isProduction,
  port: env.PORT,
  log: {
    level: env.LOG_LEVEL ?? 'info',
    /** Readable lines (pino-pretty, a development dependency) instead of JSON lines. */
    pretty: (env.LOG_FORMAT ?? (env.NODE_ENV === 'development' ? 'pretty' : 'json')) === 'pretty',
  },
  otel: {
    /** Where traces go (OTLP over HTTP); the exporter reads the other OTEL_EXPORTER_OTLP_* settings. Unset: no spans leave the process. */
    endpoint: env.OTEL_EXPORTER_OTLP_ENDPOINT,
  },
  data: {
    url: dataUrl,
    ssl: env.DATA_SSL ?? false,
    /** CA for the Postgres certificate (PEM), e.g. Supabase's root CA. */
    sslCa: env.DATA_SSL_CA,
    /** Skip certificate verification: development only (refused in production). */
    sslInsecure: env.DATA_SSL_INSECURE ?? false,
    poolMax: env.DATA_POOL_MAX,
    /**
     * The owner role for migrations (`pnpm db:migrate`): DDL rights the API's
     * runtime role (DATA_URL) must not have. Falls back to DATA_URL.
     */
    migrationUrl: env.DATA_MIGRATION_URL,
    /** The API's runtime role, granted access to core's tables after `pnpm db:migrate`. */
    runtimeRole: env.DATA_RUNTIME_ROLE,
    /** Apply migrations when the API starts: development only by default. */
    migrateOnStart: env.DATA_MIGRATE_ON_START ?? !isProduction,
    /** A role to `SET ROLE` to on each connection (session connections only). */
    role: env.DATA_ROLE,
    statementTimeoutMs: env.DATA_STATEMENT_TIMEOUT_MS,
  },
  live: {
    /** `DATA_LISTEN_URL` (or derived from DATA_URL); `off` turns live updates off. */
    listenUrl: listenUrl(),
    /** Open streams a member may have at once (browsers share one across tabs). */
    maxStreamsPerUser: env.LIVE_MAX_STREAMS_PER_USER,
  },
  setup: {
    /**
     * First-run setup (create the first organisation and owner from the UI)
     * while the database has none. Off where the SaaS side creates organisations.
     */
    enabled: env.CORE_SETUP ?? true,
  },
  auth: {
    jwtSecret: env.CORE_JWT_SECRET ?? 'erxes-core-local-development-secret',
    accessTokenTtlSeconds: env.CORE_ACCESS_TOKEN_TTL_SECONDS,
    /** Browser session (HttpOnly cookie) length. */
    sessionHours: env.CORE_SESSION_HOURS,
    /**
     * Organisation used for sign-in when neither the address nor the request
     * names one (self-hosted single organisation, local development).
     */
    defaultSubdomain: env.DEFAULT_SUBDOMAIN,
    /**
     * Members move between the organisations that have their email without signing in again
     * (a self-hosted group of companies). Never on SaaS, where organisations are strangers.
     */
    organizationSwitcher: (env.ORG_SWITCHER ?? false) && !env.SAAS,
    /** Failed sign-ins to one account within 15 minutes before owners hear about it. */
    failedSignInAlert: env.FAILED_SIGN_IN_ALERT,
    /**
     * Core's signing key (EC P-256, PKCS#8 PEM): plugin tokens and audit
     * checkpoints, verified by anyone with the public keys at
     * `/core/v1/.well-known/jwks.json`. Without it, development generates one
     * and keeps it in `signingKeyFile`; production requires it.
     */
    signingKey: env.CORE_SIGNING_KEY,
    signingKeyFile: env.CORE_SIGNING_KEY_DEV_FILE ?? './data/keys/signing-key.pem',
    /** Previous keys (PEM, public or private), still published so older signatures verify. */
    retiredSigningKeys: env.CORE_SIGNING_KEYS_RETIRED,
    encryptionKey: env.CORE_ENCRYPTION_KEY ?? 'erxes-core-local-development-encryption-key',
    retiredEncryptionKeys: (env.CORE_ENCRYPTION_KEYS_RETIRED ?? '').split(/[\s,]+/).filter(Boolean),
  },
  app: {
    /**
     * Where people open erxes, for links in emails. `{subdomain}` is replaced
     * by the organisation's (`https://{subdomain}.erxes.io`).
     */
    url: env.APP_URL,
  },
  email: {
    /**
     * `smtp` (EMAIL_SMTP_URL) or `log` (development: written to the log, not
     * sent). In production the log delivers nothing: what members send is refused.
     */
    driver: env.EMAIL_DRIVER ?? (env.EMAIL_SMTP_URL ? 'smtp' : 'log'),
    /** `smtps://user:pass@smtp.example.com:465` (SES, Mailgun, Postmark, …). */
    smtpUrl: env.EMAIL_SMTP_URL,
    from: env.EMAIL_FROM ?? 'erxes <no-reply@erxes.io>',
    /**
     * Sign-in, invitation and password reset emails an organisation may send
     * an hour to addresses no delivery proved yet, while its sending ramp is on.
     */
    authHourlyCap: env.EMAIL_AUTH_HOURLY_CAP,
    /** What the provider of `EMAIL_SMTP_URL` reports later: bounces, complaints, deliveries. */
    events: {
      /** SendGrid's Signed Event Webhook verification key (base64 SPKI); unset: its events are refused. */
      sendgridKey: env.SENDGRID_WEBHOOK_PUBLIC_KEY,
      /** SES: the configuration set every email names, whose event destination is an SNS topic. */
      sesConfigurationSet: env.SES_CONFIGURATION_SET,
      /** SES: the SNS topics its events may come through; a notification from any other is refused. */
      sesTopicArns: env.SES_EVENTS_TOPIC_ARNS,
    },
    /** Where an organisation's own SendGrid or SES is asked which domains it verified (`domains.ts`). */
    domainApis: {
      sendgrid: 'https://api.sendgrid.com/v3',
      /** SES answers at its region's endpoint unless one is set here. */
      ses: sesApi,
    },
  },
  broadcast: {
    /** Copies one broadcast sends a minute, within what the mail or SMS provider allows. */
    perMinute: env.BROADCAST_PER_MINUTE,
  },
  outbound: {
    /**
     * Webhooks and automation calls may reach http and private addresses
     * (development only: refused in production, against SSRF).
     */
    allowPrivate: env.OUTBOUND_ALLOW_PRIVATE ?? !isProduction,
  },
  integrations: {
    oauthApps,
    mcpOAuthApps: env.MCP_OAUTH_APPS,
    /**
     * One (withone.ai), which signs members in to apps such as Gmail and holds those sign-ins for
     * erxes. Members never see its name. `apiKey` null: no apps, only custom MCP servers.
     */
    one: { apiUrl: env.ONE_API_URL, apiKey: env.ONE_API_KEY ?? null },
    /** The GitHub App organisations connect GitHub through; null: personal tokens only. */
    githubApp,
    oauthCallbackUrl: env.INTEGRATION_OAUTH_CALLBACK_URL,
    metaRelay:
      env.META_RELAY_URL && env.META_RELAY_KEY
        ? { url: env.META_RELAY_URL, key: env.META_RELAY_KEY }
        : null,
  },
  chat: {
    /** The LiveKit server, which carries voice and video calls; without its keys there are none. */
    calls: {
      url: env.LIVEKIT_URL,
      apiKey: env.LIVEKIT_API_KEY,
      apiSecret: env.LIVEKIT_API_SECRET,
    },
  },
  /**
   * SaaS (erxes.io): core reads each organisation's plugins, tiers and
   * bundles from its Stripe customer and enforces them. Off: self-hosted,
   * every plugin at its top tier, nothing to check.
   */
  saas: {
    enabled: env.SAAS ?? false,
    /** erxes.io, where a refused sign-in link goes back to. */
    platformUrl: env.SAAS_PLATFORM_URL,
    /** erxes.io → core's /saas/* (PLATFORM_API_TOKEN there). */
    platformToken: env.SAAS_PLATFORM_TOKEN,
    /** Reads erxes.io's Stripe account: customers, subscriptions, products. */
    stripe: { key: env.SAAS_STRIPE_SECRET_KEY, url: 'https://api.stripe.com/v1' },
    /** erxes.io's sign-in hand-off key (its SAAS_JWT_TOKEN_SECRET, HS256). */
    handoffSecret: env.SAAS_JWT_TOKEN_SECRET,
    /** Days a plugin that left the plan stays read-only before it is turned off. */
    graceDays: env.SAAS_GRACE_DAYS,
    /** erxes.io's public keys for "Open as support" links (ES256, by `kid`); none: nobody enters. */
    supportKeys: env.SUPPORT_LOGIN_JWKS,
    /** Where owners manage the subscription; `{subdomain}` is replaced. */
    billingUrl: env.SAAS_BILLING_URL ?? 'https://erxes.io/organizations',
  },
  /**
   * Self-hosted: the erxes license (`ERXES_LICENSE`, a JWT erxes signs) and erxes' public keys
   * that verify it, built into core (`ERXES_LICENSE_KEYS`). A plugin whose manifest says
   * `requiresLicense` runs only where the license names it; every other plugin runs regardless.
   * With `activationKey` instead, core fetches the license from erxes.io (`issuer`) every day.
   */
  license: {
    token: env.ERXES_LICENSE,
    keys: ERXES_LICENSE_KEYS,
    activationKey: env.ERXES_ACTIVATION_KEY,
    issuer: env.SAAS_PLATFORM_URL,
  },
  /** The build this is, as a self-hosted server reports it to erxes.io. */
  version: env.VERSION ?? 'dev',
  assistant: {
    endpoints: assistantEndpoints,
    customProviders: env.ASSISTANT_CUSTOM_PROVIDERS,
    /**
     * Where published reports' links point: another origin that reaches this API
     * (`https://reports.example.com`), so the pages are never on erxes's own. Empty: the
     * address erxes is opened at (`/core/v1/artifacts/<slug>`).
     */
    artifactsUrl: env.ARTIFACTS_PUBLIC_URL ?? '',
  },
  compute: {
    /**
     * The compute runner (`node dist/compute.js`), which runs programs and reads documents away
     * from core's secrets and memory. Unset: threads of this process.
     */
    url: env.COMPUTE_URL,
  },
  web: {
    searchUrl: 'https://html.duckduckgo.com/html/',
    /** Optional self-hosted SearXNG instance (`SEARXNG_URL`) with JSON format enabled. */
    searxngUrl: env.SEARXNG_URL,
    tavilyApiKey: env.TAVILY_API_KEY,
    tavilyUrl: 'https://api.tavily.com/search',
    braveApiKey: env.BRAVE_SEARCH_API_KEY,
    braveUrl: 'https://api.search.brave.com/res/v1/web/search',
  },
  /** Secret → plugin name. */
  pluginKeys: env.CORE_PLUGIN_KEYS,
  plugins: {
    /**
     * Install every plugin in every organisation (new plugins once, new
     * organisations at creation). On for self-hosted and development; off
     * where the SaaS side decides what each organisation has.
     */
    autoInstall: env.PLUGINS_AUTO_INSTALL ?? env.CORE_SETUP !== false,
  },
  files: {
    /**
     * `local` (a folder on this server), `s3` (AWS S3, R2, MinIO, …) or
     * `cloudflare` (an R2 bucket, plus Images and Stream with `cloudflare.useCdn`).
     */
    driver: env.FILES_STORAGE ?? 'local',
    localDir: env.FILES_LOCAL_DIR ?? './data/files',
    s3: {
      bucket: env.S3_BUCKET ?? '',
      region: env.S3_REGION ?? 'auto',
      /** R2 / MinIO address; empty for AWS. */
      endpoint: env.S3_ENDPOINT,
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY,
      forcePathStyle: env.S3_FORCE_PATH_STYLE ?? false,
    },
    cloudflare: {
      /** The R2 bucket, through its S3 API. */
      r2: {
        bucket: env.CLOUDFLARE_BUCKET_NAME ?? '',
        region: 'auto',
        endpoint: `https://${env.CLOUDFLARE_ACCOUNT_ID ?? 'account'}.r2.cloudflarestorage.com`,
        accessKeyId: env.CLOUDFLARE_ACCESS_KEY_ID,
        secretAccessKey: env.CLOUDFLARE_SECRET_ACCESS_KEY,
        forcePathStyle: false,
      },
      /** Images go to Cloudflare Images and videos to Stream after they reach R2. */
      useCdn: env.CLOUDFLARE_USE_CDN ?? false,
      accountId: env.CLOUDFLARE_ACCOUNT_ID ?? '',
      apiToken: env.CLOUDFLARE_API_TOKEN,
      /** Images' delivery address: `<imagesUrl>/<accountHash>/<image id>/<variant>`. */
      accountHash: env.CLOUDFLARE_ACCOUNT_HASH ?? '',
      apiUrl: 'https://api.cloudflare.com/client/v4',
      imagesUrl: 'https://imagedelivery.net',
    },
    /** The deployment's limit; organisations can only lower it. */
    maxSizeMb: env.FILES_MAX_SIZE_MB,
    /** How long upload and download links work. */
    linkTtlSeconds: env.FILES_LINK_TTL_SECONDS,
    /** Uploads granted but never finished are removed after this long. */
    pendingTtlHours: env.FILES_PENDING_TTL_HOURS,
  },
  retention: {
    /** Audit log entries older than this are deleted. */
    auditDays: env.AUDIT_RETENTION_DAYS,
    /** Read notifications older than this are deleted. */
    readNotificationDays: env.NOTIFICATIONS_RETENTION_DAYS,
    /** Events are kept this long once every consumer has handled them. */
    eventDays: env.EVENTS_RETENTION_DAYS,
    /** Finished automation runs keep their step log and context this long; the run row stays. */
    runDetailDays: env.AUTOMATION_RUN_DETAILS_RETENTION_DAYS,
  },
  massDelete: {
    /** Deletions by one member or plugin in 10 minutes before owners are told … */
    alertAt: env.MASS_DELETE_ALERT,
    /** … and before they are stopped: members refused, plugins suspended. Owners aren't limited. */
    stopAt: env.MASS_DELETE_LIMIT,
  },
  agents: {
    /** Tool rounds one run may take; the round that reaches it ends the run with `turn_limit`. */
    maxTurns: env.AGENT_MAX_TURNS,
    /** Runs one organisation may start a minute, counted across every server. */
    runsPerMinute: env.AGENT_RUNS_PER_MINUTE,
  },
  /** QPay QuickQR's vendor account, which merchants are signed up under; unset: QuickQR can't be connected. */
  quickQr:
    env.QUICK_QR_USERNAME && env.QUICK_QR_PASSWORD
      ? { url: env.QUICK_QR_URL, username: env.QUICK_QR_USERNAME, password: env.QUICK_QR_PASSWORD }
      : undefined,
};
