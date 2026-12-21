import type { ChatBridge, ChatBridgeConnection } from '@erxes/core-contract';
import { Input, Label } from 'erxes-ui';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { OptionCards } from '~/components/OptionCards';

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

/** The connection, the app's channel, and which way messages go. */
export const BridgeFields = ({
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
