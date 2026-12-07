import { IconCode, IconPencil, IconPlug, IconSearch } from '@tabler/icons-react';
import {
  AppBreadcrumb,
  Badge,
  badgeVariants,
  ChoiceboxGroup,
  IconTip,
  PageContainer,
  PageHeader,
  ScrollArea,
  ToggleGroup,
} from 'erxes-ui';
import { parseAsStringLiteral, useQueryState } from 'nuqs';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { CopyField } from '~/components/CopyField';
import { paths } from '~/lib/paths';
import { useCan } from '~/modules/auth/session';
import { InfoTip } from '../agents/AgentFields';
import { McpKey } from './keys/McpKey';
import {
  CLIENT_KEYS,
  CLIENTS,
  type ClientKey,
  MODES,
  type Mode,
  type Step,
  useSteps,
} from './mcpClients';

const ClientLogo = ({ client }: { client: ClientKey }) => {
  const { logo: Logo } = CLIENTS[client];

  return Logo ? (
    <span className="flex size-9 items-center justify-center rounded-lg border bg-white">
      <Logo className="size-6" />
    </span>
  ) : (
    <span className="flex size-9 items-center justify-center rounded-lg border bg-muted">
      <IconPlug className="size-5 text-muted-foreground" aria-hidden />
    </span>
  );
};

const ClientTiles = ({
  client,
  onChange,
}: {
  client: ClientKey;
  onChange: (client: ClientKey) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'mcp' });

  return (
    <ChoiceboxGroup
      direction="row"
      aria-label={t('client', 'Client')}
      value={client}
      onValueChange={(next) => {
        const picked = CLIENT_KEYS.find((key) => key === next);

        if (picked) onChange(picked);
      }}
      className="grid grid-cols-3 sm:grid-cols-5"
    >
      {CLIENT_KEYS.map((key) => (
        <ChoiceboxGroup.Item key={key} value={key} className="items-center">
          <span className="flex flex-col items-center gap-2">
            <ClientLogo client={key} />
            {CLIENTS[key].name ?? t('other', 'Other')}
          </span>
        </ChoiceboxGroup.Item>
      ))}
    </ChoiceboxGroup>
  );
};

const StepRow = ({
  index,
  label,
  action,
  children,
}: {
  index: number;
  label: string;
  action?: ReactNode;
  children?: ReactNode;
}) => (
  <li className="flex gap-3">
    <span className="flex size-6 shrink-0 items-center justify-center rounded-full border text-xs text-muted-foreground tabular-nums">
      {index}
    </span>
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      <div className="flex min-h-6 items-center justify-between gap-3">
        <span className="text-sm font-medium">{label}</span>
        {action}
      </div>
      {children}
    </div>
  </li>
);

const Steps = ({
  steps,
  apiKey,
  onKey,
}: {
  steps: Step[];
  apiKey: string | null;
  onKey: (key: string) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'mcp' });

  return (
    <ol className="flex flex-col gap-4">
      {steps.map((step, index) =>
        step.makesKey ? (
          <StepRow
            key={step.label}
            index={index + 1}
            label={step.label}
            action={<McpKey onCreated={onKey} />}
          >
            {apiKey && (
              <>
                <CopyField value={apiKey} label={t('key-value', 'API key')} />
                <p className="text-xs text-muted-foreground">
                  {t('key-once', "Copy it now: it won't be shown again.")}
                </p>
              </>
            )}
          </StepRow>
        ) : (
          <StepRow key={step.label} index={index + 1} label={step.label}>
            {step.value && <CopyField value={step.value} label={step.label} />}
          </StepRow>
        ),
      )}
    </ol>
  );
};

const ModeSwitch = ({
  mode,
  keys,
  onChange,
}: {
  mode: Mode;
  keys: boolean;
  onChange: (mode: Mode) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'mcp' });
  const signIn = t('mode-sign-in', 'Sign in as you');

  return (
    <div className="flex items-center justify-between gap-3">
      {keys ? (
        <ToggleGroup
          variant="outline"
          size="sm"
          value={[mode]}
          onValueChange={([next]) => {
            const picked = MODES.find((one) => one === next);

            if (picked) onChange(picked);
          }}
        >
          <ToggleGroup.Item value="sign-in">{signIn}</ToggleGroup.Item>
          <ToggleGroup.Item value="key">{t('mode-key', 'API key')}</ToggleGroup.Item>
        </ToggleGroup>
      ) : (
        <Badge variant="secondary">{signIn}</Badge>
      )}
      <InfoTip
        label={
          mode === 'key'
            ? t('mode-key-tip', "Runs unattended, within the key's access.")
            : t(
                'mode-sign-in-tip',
                'Acts as you: only what your role allows. Changes are logged as made through MCP.',
              )
        }
      />
    </div>
  );
};

const Tools = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'mcp' });

  return (
    <ul className="flex flex-wrap items-center gap-2">
      <li>
        <Badge variant="secondary">
          <IconSearch aria-hidden />
          {t('tool-read', 'Search & read')}
        </Badge>
      </li>
      <li>
        <Badge variant="secondary">
          <IconPencil aria-hidden />
          {t('tool-write', 'Write · asks first')}
        </Badge>
      </li>
      <li>
        <IconTip label={t('tool-execute-tip', 'On with "Calculate over many records"')}>
          <Link
            to={paths.settings.assistantModel}
            className={badgeVariants({ variant: 'secondary' })}
          >
            <IconCode aria-hidden />
            {t('tool-execute', 'Run code · reads only')}
          </Link>
        </IconTip>
      </li>
    </ul>
  );
};

export const McpPage = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'mcp' });
  const can = useCan();
  const url = `${window.location.origin}/core/v1/mcp`;

  const [client, setClient] = useQueryState(
    'client',
    parseAsStringLiteral(CLIENT_KEYS).withDefault('claude-code'),
  );

  const [chosen, setMode] = useQueryState(
    'mode',
    parseAsStringLiteral(MODES).withDefault('sign-in'),
  );

  const [apiKey, setApiKey] = useState<string | null>(null);
  const { keys } = CLIENTS[client];
  const mode = keys ? chosen : 'sign-in';
  const makesKeys = can('api_keys.create');

  const steps = useSteps(client, mode, url, apiKey).filter((step) => makesKeys || !step.makesKey);

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[{ label: t('title', 'MCP server'), to: paths.settings.mcp, icon: IconPlug }]}
          />
        </PageHeader.Start>
      </PageHeader>
      <ScrollArea className="flex-1">
        <div className="mx-auto flex max-w-2xl flex-col gap-4 p-6">
          <ClientTiles client={client} onChange={(next) => void setClient(next)} />
          <section className="flex flex-col gap-5 rounded-lg border bg-background p-5">
            <ModeSwitch mode={mode} keys={keys} onChange={(next) => void setMode(next)} />
            <Steps steps={steps} apiKey={apiKey} onKey={setApiKey} />
          </section>
          <Tools />
        </div>
      </ScrollArea>
    </PageContainer>
  );
};
