import type { McpProbe, McpServer } from '@erxes/core-contract/mcpServers';
import { IconApps, IconKey, IconList, IconLogin2, IconPlus, IconX } from '@tabler/icons-react';
import { Button, Input, Label } from 'erxes-ui';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Segmented } from '~/components/Segmented';
import { CopyUrlField } from '~/modules/settings/vault/GithubAppForm';
import { ClientSecretInput } from '~/modules/settings/vault/SignInForm';

export type AuthKind = McpProbe['auth'];

/** How a server signs in; an app's sign-in is not the member's to fill in. */
export const authKindOf = ({ auth }: Pick<McpServer, 'auth'>): AuthKind =>
  auth === 'vault' ? 'none' : auth;

interface Header {
  key: string;
  name: string;
  value: string;
}

export interface AuthDraft {
  auth: AuthKind;
  bearerToken: string;
  headers: Header[];
  clientId: string;
  clientSecret: string;
}

const blankHeader = (): Header => ({ key: crypto.randomUUID(), name: '', value: '' });

export const emptyAuth = (auth: AuthKind, clientId = ''): AuthDraft => ({
  auth,
  bearerToken: '',
  headers: [blankHeader()],
  clientId,
  clientSecret: '',
});

export const credentialsOf = ({
  auth,
  bearerToken,
  headers,
  clientId,
  clientSecret,
}: AuthDraft) => {
  const filled = headers.flatMap(({ name, value }) =>
    name.trim() ? [{ name: name.trim(), value }] : [],
  );

  return {
    ...(auth === 'bearer' && bearerToken.trim() ? { bearerToken: bearerToken.trim() } : {}),
    ...(auth === 'headers' && filled.length ? { headers: filled } : {}),
    ...(auth === 'oauth' && clientId.trim() ? { clientId: clientId.trim() } : {}),
    ...(auth === 'oauth' && clientSecret.trim() ? { clientSecret: clientSecret.trim() } : {}),
  };
};

interface FieldsProps {
  draft: AuthDraft;
  onChange: (draft: AuthDraft) => void;
  keep: boolean;
}

const HeaderRows = ({ draft, onChange, keep }: FieldsProps) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });

  const set = (header: Header) =>
    onChange({
      ...draft,
      headers: draft.headers.map((row) => (row.key === header.key ? header : row)),
    });

  return (
    <div className="space-y-2">
      {draft.headers.map((header) => (
        <div key={header.key} className="flex gap-2">
          <Input
            aria-label={t('header-name', 'Header')}
            placeholder="X-Api-Key"
            value={header.name}
            onChange={(event) => set({ ...header, name: event.target.value })}
          />
          <Input
            aria-label={t('header-value', 'Value')}
            type="password"
            autoComplete="off"
            placeholder={keep ? t('unchanged', 'Unchanged') : t('header-value', 'Value')}
            value={header.value}
            onChange={(event) => set({ ...header, value: event.target.value })}
          />
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('remove-header', 'Remove header')}
            disabled={draft.headers.length < 2}
            onClick={() =>
              onChange({ ...draft, headers: draft.headers.filter((row) => row.key !== header.key) })
            }
          >
            <IconX />
          </Button>
        </div>
      ))}
      <Button
        variant="ghost"
        size="sm"
        onClick={() => onChange({ ...draft, headers: [...draft.headers, blankHeader()] })}
      >
        <IconPlus />
        {t('add-header', 'Add header')}
      </Button>
    </div>
  );
};

const ClientFields = ({
  draft,
  onChange,
  callbackUrl,
}: Omit<FieldsProps, 'keep'> & { callbackUrl: string | null }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const id = useId();

  return (
    <div className="space-y-3">
      {callbackUrl && <CopyUrlField label={t('callback-url', 'Callback URL')} url={callbackUrl} />}
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-client`}>{t('client-id', 'Client ID')}</Label>
        <Input
          id={`${id}-client`}
          value={draft.clientId}
          onChange={(event) => onChange({ ...draft, clientId: event.target.value })}
        />
      </div>
      <ClientSecretInput
        id={`${id}-secret`}
        label={t('client-secret', 'Client secret')}
        value={draft.clientSecret}
        onChange={(clientSecret) => onChange({ ...draft, clientSecret })}
      />
    </div>
  );
};

export const AuthFields = ({
  methods,
  draft,
  onChange,
  keep,
  ready,
  serverApp,
  callbackUrl,
}: FieldsProps & {
  methods: readonly AuthKind[];
  ready: boolean;
  serverApp: boolean;
  callbackUrl: string | null;
}) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const id = useId();
  const ownApp = !serverApp && !ready;

  if (!methods.some((method) => method !== 'none')) return null;

  const options = [
    ownApp
      ? { value: 'oauth' as const, label: t('auth-own-app', 'Own app'), icon: IconApps }
      : { value: 'oauth' as const, label: t('auth-oauth', 'OAuth'), icon: IconLogin2 },
    { value: 'bearer' as const, label: t('auth-bearer', 'Token'), icon: IconKey },
    { value: 'headers' as const, label: t('auth-headers', 'Headers'), icon: IconList },
  ].filter((option) => methods.includes(option.value));

  return (
    <div className="space-y-3">
      {options.length > 1 && (
        <Segmented
          label={t('auth', 'Sign-in')}
          value={draft.auth}
          onChange={(auth) => onChange({ ...draft, auth })}
          options={options}
        />
      )}
      {draft.auth === 'bearer' && (
        <div className="space-y-1.5">
          <Label htmlFor={id}>{t('token', 'Bearer token')}</Label>
          <Input
            id={id}
            type="password"
            autoComplete="off"
            placeholder={keep ? t('unchanged', 'Unchanged') : 'sk-…'}
            value={draft.bearerToken}
            onChange={(event) => onChange({ ...draft, bearerToken: event.target.value })}
          />
        </div>
      )}
      {draft.auth === 'headers' && <HeaderRows draft={draft} onChange={onChange} keep={keep} />}
      {ownApp && draft.auth === 'oauth' && (
        <ClientFields draft={draft} onChange={onChange} callbackUrl={callbackUrl} />
      )}
    </div>
  );
};

export const ProbedAuthFields = ({
  probe,
  draft,
  onChange,
}: Omit<FieldsProps, 'keep'> & { probe: McpProbe }) => (
  <AuthFields
    methods={probe.authMethods}
    draft={draft}
    onChange={onChange}
    keep={false}
    ready={Boolean(probe.oauth?.ready)}
    serverApp={Boolean(probe.oauth?.serverApp)}
    callbackUrl={probe.callbackUrl}
  />
);
