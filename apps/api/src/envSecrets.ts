import { readFileSync } from 'node:fs';

/** Settings that may also come from a file named by `<NAME>_FILE` (Docker and Kubernetes secrets). */
const SECRETS = [
  'DATA_URL',
  'DATA_MIGRATION_URL',
  'DATA_LISTEN_URL',
  'DATA_SSL_CA',
  'CORE_JWT_SECRET',
  'CORE_SIGNING_KEY',
  'CORE_SIGNING_KEYS_RETIRED',
  'CORE_ENCRYPTION_KEY',
  'CORE_ENCRYPTION_KEYS_RETIRED',
  'CORE_PLUGIN_KEYS',
  'EMAIL_SMTP_URL',
  'SAAS_PLATFORM_TOKEN',
  'SAAS_JWT_TOKEN_SECRET',
  'SAAS_STRIPE_SECRET_KEY',
  'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY',
  'CLOUDFLARE_ACCESS_KEY_ID',
  'CLOUDFLARE_SECRET_ACCESS_KEY',
  'CLOUDFLARE_API_TOKEN',
  'QUICK_QR_PASSWORD',
  'INTEGRATION_OAUTH_APPS',
  'MCP_OAUTH_APPS',
  'ONE_CLIENT_SECRET',
  'META_APP_SECRET',
  'META_RELAY_KEY',
  'LIVEKIT_API_SECRET',
  'GITHUB_APP_PRIVATE_KEY',
  'ERXES_LICENSE',
  'ERXES_ACTIVATION_KEY',
  'GITHUB_APP_CLIENT_SECRET',
  'ASSISTANT_CUSTOM_PROVIDERS',
  'ASSISTANT_FIREBASE_CREDENTIALS',
] as const;

/** Every secret setting, from the file `<NAME>_FILE` names or from the environment itself. */
export const readSecrets = (environment: NodeJS.ProcessEnv) =>
  Object.fromEntries(
    SECRETS.map((name) => {
      const file = environment[`${name}_FILE`];

      return [name, file ? readFileSync(file, 'utf8') : environment[name]];
    }),
  );
