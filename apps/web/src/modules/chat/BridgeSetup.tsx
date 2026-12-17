import type { ChatBridge, ChatChannel } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconArrowLeft } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, Input, Label } from 'erxes-ui';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { OptionCards } from '~/components/OptionCards';
import { PROVIDER_ORDER, PROVIDERS } from './providers';
import { useChatAction } from './useChat';

type Provider = ChatBridge['provider'];

type Direction = ChatBridge['direction'];

/** What each app's form asks for, and where in the app to find it. */
const FIELDS: Record<
  Provider,
  { key: 'secret' | 'inboundSecret' | 'externalChannelId'; label: string; hint: string }[]
> = {
  slack: [
    {
      key: 'secret',
      label: 'Bot token',
      hint: 'OAuth & Permissions › Bot User OAuth Token (xoxb-…)',
    },
    { key: 'inboundSecret', label: 'Signing secret', hint: 'Basic Information › App Credentials' },
    {
      key: 'externalChannelId',
      label: 'Channel ID',
      hint: 'Channel details › About, at the bottom (C0…)',
    },
  ],
  discord: [
    {
      key: 'secret',
      label: 'Webhook URL',
      hint: 'Channel › Edit › Integrations › Webhooks › Copy URL',
    },
    {
      key: 'inboundSecret',
      label: 'Bot token',
      hint: 'Developer Portal › Bot › Token, with Message Content on',
    },
    {
      key: 'externalChannelId',
      label: 'Channel ID',
      hint: 'Developer Mode on › right-click the channel › Copy ID',
    },
  ],
  telegram: [
    { key: 'secret', label: 'Bot token', hint: '@BotFather › /newbot, a bot only for this bridge' },
    {
      key: 'externalChannelId',
      label: 'Chat ID',
      hint: 'Add the bot to the group; its id starts with -100',
    },
  ],
  webhook: [
    {
      key: 'secret',
      label: 'Incoming webhook URL',
      hint: 'Where erxes posts: Mattermost, Rocket.Chat, Google Chat, n8n…',
    },
  ],
};

/** The steps each app takes, shown above its form. */
const STEPS: Record<Provider, string[]> = {
  slack: [
    'Create an app at api.slack.com/apps with the bot scopes chat:write, chat:write.customize, channels:history and users:read, and install it.',
    'Invite the app to the channel with /invite @your-app.',
    'Save here, then paste the address erxes shows into Event Subscriptions › Request URL and subscribe to message.channels.',
  ],
  discord: [
    'Create a webhook in the Discord channel: erxes posts through it, as each writer.',
    'To bring messages back, add a bot with the Message Content intent to the server.',
    'Save here: erxes listens to the channel through Discord’s gateway.',
  ],
  telegram: [
    'Create a bot with @BotFather and add it to your group.',
    'Save here: erxes points the bot’s webhook at this channel by itself.',
  ],
  webhook: [
    'Paste the app’s incoming webhook to send messages there.',
    'Save here, then set the app’s outgoing webhook to the address erxes shows. It posts JSON with text and username.',
  ],
};

const ProviderPick = ({ onPick }: { onPick: (provider: Provider) => void }) => {
  const { t } = useTranslation('chat');

  return (
    <div className="grid grid-cols-2 gap-2">
      {PROVIDER_ORDER.map((provider) => {
        const { icon: Icon, name } = PROVIDERS[provider];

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
              {t(`provider-${provider}`, {
                defaultValue:
                  provider === 'webhook' ? 'Any app with webhooks' : 'Both ways, as each writer',
              })}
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

/** The app's steps, which way messages go, and its tokens. */
const SetupFields = ({
  provider,
  direction,
  onDirection,
  values,
  onValues,
}: {
  provider: Provider;
  direction: Direction;
  onDirection: (direction: Direction) => void;
  values: Record<string, string>;
  onValues: (values: Record<string, string>) => void;
}) => {
  const { t } = useTranslation('chat');
  const formId = useId();

  return (
    <>
      <ol className="flex list-decimal flex-col gap-1.5 rounded-lg bg-muted/50 py-3 pr-3 pl-8 text-xs text-muted-foreground">
        {STEPS[provider].map((step, index) => (
          <li key={step}>{t(`step-${provider}-${index}`, step)}</li>
        ))}
      </ol>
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
      {FIELDS[provider].map((field) => (
        <div key={field.key} className="flex flex-col gap-1.5">
          <Label htmlFor={`${formId}-${field.key}`}>
            {t(`field-${provider}-${field.key}`, field.label)}
          </Label>
          <Input
            id={`${formId}-${field.key}`}
            type={field.key === 'externalChannelId' ? 'text' : 'password'}
            autoComplete="off"
            value={values[field.key] ?? ''}
            onChange={(event) => onValues({ ...values, [field.key]: event.target.value })}
          />
          <span className="text-xs text-muted-foreground">
            {t(`hint-${provider}-${field.key}`, field.hint)}
          </span>
        </div>
      ))}
    </>
  );
};

/** Connects the channel to one app: its steps, its tokens, and which way messages go. */
export const BridgeSetup = ({
  channel,
  onDone,
  onCancel,
}: {
  channel: ChatChannel;
  onDone: (inboundUrl: string, provider: Provider) => void;
  onCancel: () => void;
}) => {
  const { t } = useTranslation('chat');
  const { refresh } = useChatAction();
  const [provider, setProvider] = useState<Provider | null>(null);
  const [direction, setDirection] = useState<Direction>('both');
  const [values, setValues] = useState<Record<string, string>>({});

  const create = useMutation(
    orpc.chatBridges.create.mutationOptions({
      onSuccess: (bridge) => {
        void refresh();
        onDone(bridge.inboundUrl, bridge.provider);
      },
    }),
  );

  if (!provider) return <ProviderPick onPick={setProvider} />;

  const { name } = PROVIDERS[provider];
  const value = (key: string) => values[key]?.trim() || undefined;

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        create.mutate({
          channelId: channel.id,
          provider,
          name: value('name') ?? `${name} · #${channel.name ?? ''}`,
          direction,
          secret: value('secret'),
          inboundSecret: value('inboundSecret'),
          externalChannelId: value('externalChannelId'),
        });
      }}
    >
      <SetupTitle provider={provider} onBack={() => setProvider(null)} />
      <SetupFields
        provider={provider}
        direction={direction}
        onDirection={setDirection}
        values={values}
        onValues={setValues}
      />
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
        <Button type="submit" disabled={create.isPending}>
          {create.isPending ? t('checking', 'Checking…') : t('connect', 'Connect')}
        </Button>
      </div>
    </form>
  );
};
