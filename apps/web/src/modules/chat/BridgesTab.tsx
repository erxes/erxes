import type { ChatBridge, ChatChannel } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconDots, IconPlugConnected, IconPlus } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Badge, Button, DropdownMenu, Spinner, useConfirm, useFormat, useToast } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ShownOnce } from '~/components/ShownOnce';
import { BridgeSetup } from './BridgeSetup';
import { PanelEmpty } from './PanelEmpty';
import { PROVIDERS } from './providers';
import { useBridges, useChatAction } from './useChat';

const STATUS_VARIANTS = { active: 'success', paused: 'secondary', failing: 'destructive' } as const;

const BridgeMenu = ({
  bridge,
  onAddress,
}: {
  bridge: ChatBridge;
  onAddress: (url: string) => void;
}) => {
  const { t } = useTranslation('chat');
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const { refresh, failed } = useChatAction();
  const options = { onSuccess: refresh, onError: failed };
  const update = useMutation(orpc.chatBridges.update.mutationOptions(options));
  const remove = useMutation(orpc.chatBridges.remove.mutationOptions(options));

  const test = useMutation(
    orpc.chatBridges.test.mutationOptions({
      onSuccess: () => toast({ title: t('test-sent', 'Test message sent') }),
      onError: failed,
    }),
  );

  const rotate = useMutation(
    orpc.chatBridges.rotate.mutationOptions({
      onSuccess: (done) => onAddress(done.inboundUrl),
      onError: failed,
    }),
  );

  return (
    <DropdownMenu>
      <DropdownMenu.Trigger
        render={
          <Button variant="ghost" size="icon" aria-label={t('bridge-actions', 'Bridge actions')} />
        }
      >
        <IconDots />
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end">
        {bridge.direction !== 'inbound' && (
          <DropdownMenu.Item onClick={() => test.mutate({ id: bridge.id })}>
            {t('send-test', 'Send a test message')}
          </DropdownMenu.Item>
        )}
        <DropdownMenu.Item
          onClick={() =>
            update.mutate({
              id: bridge.id,
              status: bridge.status === 'paused' ? 'active' : 'paused',
            })
          }
        >
          {bridge.status === 'paused' ? t('resume', 'Resume') : t('pause', 'Pause')}
        </DropdownMenu.Item>
        {bridge.direction !== 'outbound' && bridge.provider !== 'discord' && (
          <DropdownMenu.Item onClick={() => rotate.mutate({ id: bridge.id })}>
            {t('new-address', 'New inbound address')}
          </DropdownMenu.Item>
        )}
        <DropdownMenu.Separator />
        <DropdownMenu.Item
          variant="destructive"
          onClick={() =>
            void confirm({
              message: t('remove-bridge-confirm', 'Disconnect {{name}}? Its tokens are deleted.', {
                name: bridge.name,
              }),
            }).then(() => remove.mutate({ id: bridge.id }))
          }
        >
          {t('disconnect', 'Disconnect')}
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};

const BridgeRow = ({
  bridge,
  onAddress,
}: {
  bridge: ChatBridge;
  onAddress: (url: string) => void;
}) => {
  const { t } = useTranslation('chat');
  const format = useFormat();
  const { icon: Icon, name } = PROVIDERS[bridge.provider];
  const last = bridge.lastDeliveredAt ?? bridge.lastReceivedAt;

  const directions = {
    both: t('direction-both', 'Both ways'),
    outbound: t('direction-out', 'From erxes only'),
    inbound: t('direction-in', 'Into erxes only'),
  };

  return (
    <li className="flex flex-col gap-2 rounded-xl border p-3">
      <div className="flex items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
          <Icon className="size-5 text-foreground" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-semibold text-foreground">{bridge.name}</span>
          <span className="text-xs text-muted-foreground">
            {name} · {directions[bridge.direction]}
          </span>
        </div>
        <Badge variant={STATUS_VARIANTS[bridge.status]} size="sm">
          {t(`status-${bridge.status}`, bridge.status)}
        </Badge>
        <BridgeMenu bridge={bridge} onAddress={onAddress} />
      </div>
      {bridge.lastError && bridge.status === 'failing' && (
        <p className="rounded-md bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive-text">
          {bridge.lastError}
        </p>
      )}
      {last && (
        <span className="text-xs text-muted-foreground">
          {t('last-activity', 'Last message {{when}}', { when: format.relative(last) })}
        </span>
      )}
    </li>
  );
};

/** The channel's bridges to other apps, and connecting a new one. */
export const BridgesTab = ({ channel }: { channel: ChatChannel }) => {
  const { t } = useTranslation('chat');
  const bridges = useBridges(channel.id, true);
  const [adding, setAdding] = useState(false);
  const [address, setAddress] = useState<string | null>(null);
  const list = bridges.data?.data ?? [];

  return (
    <div className="flex flex-col gap-4 p-4">
      {address && (
        <ShownOnce
          value={address}
          title={t('inbound-address', 'The app’s address in erxes')}
          description={t(
            'inbound-address-hint',
            'Paste it into the other app so its messages come here. It is shown only now; make a new one from the bridge’s menu if you lose it.',
          )}
          onClose={() => setAddress(null)}
        />
      )}
      {adding ? (
        <BridgeSetup
          channel={channel}
          onCancel={() => setAdding(false)}
          onDone={(url, provider) => {
            setAdding(false);

            if (provider !== 'discord') setAddress(url);
          }}
        />
      ) : (
        <>
          {bridges.isPending && <Spinner className="self-center" />}
          {bridges.isError && (
            <p role="alert" className="text-sm text-destructive-text">
              {messageOf(bridges.error)}
            </p>
          )}
          {bridges.isSuccess && !list.length && (
            <PanelEmpty
              icon={<IconPlugConnected />}
              title={t('no-bridges', 'Not connected to other apps')}
              hint={t(
                'no-bridges-hint',
                'Bridge this channel to Slack, Discord, Telegram or any app with webhooks: messages cross both ways, under each writer’s name.',
              )}
            />
          )}
          <ul className="flex flex-col gap-2">
            {list.map((bridge) => (
              <BridgeRow key={bridge.id} bridge={bridge} onAddress={setAddress} />
            ))}
          </ul>
          {!channel.archivedAt && (
            <Button variant="outline" onClick={() => setAdding(true)}>
              <IconPlus />
              {t('connect-an-app', 'Connect an app')}
            </Button>
          )}
        </>
      )}
    </div>
  );
};
