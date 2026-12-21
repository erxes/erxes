import type { ChatBridge, ChatBridgeConnection, ChatChannel } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconArrowLeft, IconExternalLink } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, Spinner } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { AsksAsField } from './BridgeAsker';
import { BridgeFields } from './BridgeFields';
import { PROVIDER_ORDER, PROVIDERS } from './providers';
import { useBridgeConnections, useChatAction } from './useChat';

type Provider = ChatBridge['provider'];

type Direction = ChatBridge['direction'];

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

interface SetupProps {
  channel: ChatChannel;
  onDone: () => void;
  onCancel: () => void;
}

const SetupFooter = ({
  error,
  pending,
  ready,
  onCancel,
}: {
  error: string | null;
  pending: boolean;
  ready: boolean;
  onCancel: () => void;
}) => {
  const { t } = useTranslation('chat');

  return (
    <>
      {error && (
        <p
          role="alert"
          className="rounded-md bg-destructive/10 p-2.5 text-xs text-destructive-text"
        >
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          {t('cancel', 'Cancel')}
        </Button>
        {ready && (
          <Button type="submit" disabled={pending}>
            {pending ? t('checking', 'Checking…') : t('connect', 'Connect')}
          </Button>
        )}
      </div>
    </>
  );
};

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
  const { refresh } = useChatAction();
  const [picked, setPicked] = useState('');
  const [direction, setDirection] = useState<Direction>('both');
  const [channelId, setChannelId] = useState('');
  const [asksAs, setAsksAs] = useState<string | null>(null);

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
          asksAs: direction === 'outbound' ? null : asksAs,
        });
      }}
    >
      <SetupTitle provider={provider} onBack={onBack} />
      {connectionId ? (
        <>
          <BridgeFields
            provider={provider}
            connections={connections}
            connectionId={connectionId}
            onConnection={setPicked}
            direction={direction}
            onDirection={setDirection}
            channelId={channelId}
            onChannelId={setChannelId}
          />
          {direction !== 'outbound' && (
            <AsksAsField channelId={channel.id} value={asksAs} onChange={setAsksAs} />
          )}
        </>
      ) : (
        <NoConnection provider={provider} />
      )}
      <SetupFooter
        error={create.isError ? messageOf(create.error) : null}
        pending={create.isPending}
        ready={Boolean(connectionId)}
        onCancel={onCancel}
      />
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
