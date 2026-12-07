import { useTranslation } from 'react-i18next';
import { logoOf } from '../integrations/logos';

export const CLIENT_KEYS = ['claude-code', 'codex', 'claude', 'chatgpt', 'other'] as const;

export type ClientKey = (typeof CLIENT_KEYS)[number];

export const MODES = ['sign-in', 'key'] as const;

export type Mode = (typeof MODES)[number];

export const CLIENTS = {
  'claude-code': { name: 'Claude Code', logo: logoOf('anthropic'), keys: true },
  codex: { name: 'Codex', logo: logoOf('openai'), keys: true },
  claude: { name: 'Claude', logo: logoOf('anthropic'), keys: false },
  chatgpt: { name: 'ChatGPT', logo: logoOf('openai'), keys: false },
  other: { name: null, logo: null, keys: true },
} satisfies Record<ClientKey, unknown>;

export interface Step {
  label: string;
  value?: string;
  makesKey?: boolean;
}

export const useSteps = (
  client: ClientKey,
  mode: Mode,
  url: string,
  key: string | null,
): Step[] => {
  const { t } = useTranslation('settings', { keyPrefix: 'mcp' });
  const bearer = key ?? '<key>';
  const run = t('step-run', 'Run');
  const signIn = t('step-sign-in', 'Sign in');
  const asks = { label: t('step-asks', 'Sign in when the app asks') };
  const address = { label: t('step-address', 'Server address'), value: url };
  const makeKey = { label: t('step-key', 'Create a key'), makesKey: true };
  const connector = [{ label: t('step-connector', 'Add a custom connector'), value: url }, asks];

  const steps: Record<ClientKey, Record<Mode, Step[]>> = {
    'claude-code': {
      'sign-in': [
        { label: run, value: `claude mcp add --transport http erxes ${url}` },
        { label: signIn, value: '/mcp' },
      ],
      key: [
        makeKey,
        {
          label: run,
          value: `claude mcp add --transport http erxes ${url} --header "Authorization: Bearer ${bearer}"`,
        },
      ],
    },
    codex: {
      'sign-in': [
        { label: run, value: `codex mcp add erxes --url ${url}` },
        { label: signIn, value: 'codex mcp login erxes' },
      ],
      key: [
        makeKey,
        { label: t('step-export', 'Set the key'), value: `export ERXES_API_KEY=${bearer}` },
        {
          label: run,
          value: `codex mcp add erxes --url ${url} --bearer-token-env-var ERXES_API_KEY`,
        },
      ],
    },
    claude: { 'sign-in': connector, key: connector },
    chatgpt: { 'sign-in': connector, key: connector },
    other: {
      'sign-in': [address, asks],
      key: [
        makeKey,
        address,
        { label: t('step-header', 'Header'), value: `Authorization: Bearer ${bearer}` },
      ],
    },
  };

  return steps[client][mode];
};
