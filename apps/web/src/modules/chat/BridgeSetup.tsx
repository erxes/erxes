import type { ChatBridge, ChatBridgeConnection, ChatChannel } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconArrowLeft, IconExternalLink } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, Input, Label, Spinner } from 'erxes-ui';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { OptionCards } from '~/components/OptionCards';
import { paths } from '~/lib/paths';
import { PROVIDER_ORDER, PROVIDERS } from './providers';
import { useBridgeConnections, useChatAction } from './useChat';

type Provider = ChatBridge['provider'];

type Direction = ChatBridge['direction'];

/** Where in the app its channel's id is; a Webhook connection is one channel and has none. */
const CHANNEL_FIELDS: Record<Exclude<Provider, 'webhook'>, { label: string; hint: string }> = {
  slack: { label: 'Channel ID', hint: 'Channel details › About, at the bottom (C0…)' },
  discord: { label: 'Channel ID', hint: 'Developer Mode on › right-click the channel › Copy ID' },
  telegram: { label: 'Chat ID', hint: 'The group’s id, which starts with -100' },
};

/** What to do in the app itself, before and after connecting. */
const STEPS: Record<Provider, string[]> = {
  slack: [
    'The Slack app needs the bot scopes chat:write, chat:write.customize, channels:read, channels:history and users:read.',
    'Invite the app to the channel with /invite @your-app.',
    'Once connected, paste the address erxes shows into the app’s Event Subscriptions › Request URL and subscribe to message.channels.',
  ],
  discord: [
    'Give the bot Manage Webhooks in the channel: erxes posts through a webhook, as each writer.',
    'Turn on the bot’s Message Content intent to bring messages back.',
  ],
  telegram: [
    'Add the bot to the group, and turn its privacy mode off in @BotFather so it reads every message.',
  ],
  webhook: [
    'Once connected, set the app’s outgoing webhook to the address erxes shows. It posts JSON with text and username.',
  ],
};

const ProviderPick = ({
  counts,
  onPick,
}: {
  counts: Map<Provider, number>;
  onPick: (provider: Provider) => void;
}) => {
  const { t } = useTranslation('chat');

  return (
    <div className="grid grid-cols-2 gap-2">
      {PROVIDER_ORDER.map((provider) => {
        const { icon: Icon, name } = PROVIDERS[provider];
        const count = counts.get(provider) ?? 0;

        return (
          <button
            key={provider}
            type="button"
            onClick={() => onPick(provider)}
            className="flex flex-col items-start gap-2 rounded-xl border bg-background p-3 text-left transition-colors hover:border-primary/40 hover:bg-accent"
          >
            <span className="flex size-9 items-center justify-center rounded-lg bg-muted">
              <Icon className="size-5 text-foreground" />
            </span>
            <span className="text-sm font-semibold text-foreground">{name}</span>
            <span className="text-xs text-muted-foreground">
              {count
                ? t('connections-count', '{{count}} connections', { count })
                : t('not-connected-yet', 'Not connected yet')}
            </span>
          </button>
        );
      })}
    </div>
  );
};

const SetupTitle = ({ provider, onBack }: { provider: Provider; onBack: () => void }) => {
  const { t } = useTranslation('chat');
  const { icon: Icon, name } = PROVIDERS[provider];

  return (
    <div className="flex items-center gap-2">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t('back', 'Back')}
        onClick={onBack}
      >
        <IconArrowLeft />
      </Button>
      <Icon className="size-5" />
      <h3 className="text-sm font-semibold text-foreground">
        {t('connect-app', 'Connect {{app}}', { app: name })}
      </h3>
    </div>
  );
};

/** No connection of the app yet: it is made once, in Settings › Integrations. */
const NoConnection = ({ provider }: { provider: Provider }) => {
  const { t } = useTranslation('chat');
  const { name } = PROVIDERS[provider];

  return (
    <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed p-4">
      <p className="text-sm text-foreground">
        {t('no-connection', 'Connect {{app}} once in Settings › Integrations', { app: name })}
      </p>
      <p className="text-xs text-muted-foreground">
        {t(
          'no-connection-hint',
          'Its tokens stay there, and every channel and automation can use the connection.',
        )}
      </p>
      <Button variant="outline" render={<Link to={paths.settings.integration(provider)} />}>
        <IconExternalLink />
        {t('open-integrations', 'Open {{app}} in Integrations', { app: name })}
      </Button>
    </div>
  );
};

/** The connection, the app's channel, and which way messages go. */
const SetupFields = ({
  provider,
  connections,
  connectionId,
  onConnection,
  direction,
  onDirection,
  channelId,
  onChannelId,
}: {
  provider: Provider;
  connections: ChatBridgeConnection[];
  connectionId: string;
  onConnection: (id: string) => void;
  direction: Direction;
  onDirection: (direction: Direction) => void;
  channelId: string;
  onChannelId: (value: string) => void;
}) => {
  const { t } = useTranslation('chat');
  const formId = useId();
  const field = provider === 'webhook' ? null : CHANNEL_FIELDS[provider];

  return (
    <>
      <OptionCards
        look="chip"
        label={t('connection', 'Connection')}
        options={connections.map((connection) => ({ key: connection.id, label: connection.name }))}
        selected={[connectionId]}
        onPick={onConnection}
      />
      <ol className="flex list-decimal flex-col gap-1.5 rounded-lg bg-muted/50 py-3 pr-3 pl-8 text-xs text-muted-foreground">
        {STEPS[provider].map((step, index) => (
          <li key={step}>{t(`step-${provider}-${index}`, step)}</li>
        ))}
      </ol>
      {field && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${formId}-channel`}>{t(`field-${provider}-channel`, field.label)}</Label>
          <Input
            id={`${formId}-channel`}
            autoComplete="off"
            value={channelId}
            onChange={(event) => onChannelId(event.target.value)}
          />
          <span className="text-xs text-muted-foreground">
            {t(`hint-${provider}-channel`, field.hint)}
          </span>
        </div>
      )}
      <OptionCards
        look="chip"
        label={t('direction', 'Messages go')}
        options={[
          { key: 'both', label: t('direction-both', 'Both ways') },
          { key: 'outbound', label: t('direction-out', 'From erxes only') },
          { key: 'inbound', label: t('direction-in', 'Into erxes only') },
        ]}
        selected={[direction]}
        onPick={onDirection}
      />
    </>
  );
};

interface SetupProps {
  channel: ChatChannel;
  onDone: () => void;
  onCancel: () => void;
}

/** The app's form: its connection, its channel and which way messages go. */
const ConnectForm = ({
  channel,
  provider,
  connections,
  onBack,
  onDone,
  onCancel,
}: SetupProps & {
  provider: Provider;
  connections: ChatBridgeConnection[];
  onBack: () => void;
}) => {
  const { t } = useTranslation('chat');
  const { refresh } = useChatAction();
  const [picked, setPicked] = useState('');
  const [direction, setDirection] = useState<Direction>('both');
  const [channelId, setChannelId] = useState('');

  const create = useMutation(
    orpc.chatBridges.create.mutationOptions({
      onSuccess: () => {
        void refresh();
        onDone();
      },
    }),
  );

  const connectionId = connections.some((connection) => connection.id === picked)
    ? picked
    : connections[0]?.id;

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();

        if (!connectionId) return;

        create.mutate({
          channelId: channel.id,
          connectionId,
          name: `${PROVIDERS[provider].name} · #${channel.name ?? ''}`,
          direction,
          externalChannelId: channelId.trim() || undefined,
        });
      }}
    >
      <SetupTitle provider={provider} onBack={onBack} />
      {connectionId ? (
        <SetupFields
          provider={provider}
          connections={connections}
          connectionId={connectionId}
          onConnection={setPicked}
          direction={direction}
          onDirection={setDirection}
          channelId={channelId}
          onChannelId={setChannelId}
        />
      ) : (
        <NoConnection provider={provider} />
      )}
      {create.isError && (
        <p
          role="alert"
          className="rounded-md bg-destructive/10 p-2.5 text-xs text-destructive-text"
        >
          {messageOf(create.error)}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          {t('cancel', 'Cancel')}
        </Button>
        {connectionId && (
          <Button type="submit" disabled={create.isPending}>
            {create.isPending ? t('checking', 'Checking…') : t('connect', 'Connect')}
          </Button>
        )}
      </div>
    </form>
  );
};

/** Bridges the channel to one app, through one of the organisation's connections to it. */
export const BridgeSetup = (props: SetupProps) => {
  const [provider, setProvider] = useState<Provider | null>(null);
  const [waiting, setWaiting] = useState(false);
  const connections = useBridgeConnections(waiting);
  const all = connections.data?.data ?? [];
  const missing = Boolean(provider) && !all.some((connection) => connection.provider === provider);

  // Waiting while the picked app has no connection yet: it is being made in Integrations.
  if (connections.isSuccess && missing !== waiting) setWaiting(missing);

  if (connections.isPending) return <Spinner className="self-center" />;

  if (!provider) {
    const counts = new Map<Provider, number>();

    for (const connection of all)
      counts.set(connection.provider, (counts.get(connection.provider) ?? 0) + 1);

    return <ProviderPick counts={counts} onPick={setProvider} />;
  }

  return (
    <ConnectForm
      {...props}
      provider={provider}
      connections={all.filter((connection) => connection.provider === provider)}
      onBack={() => setProvider(null)}
    />
  );
};
