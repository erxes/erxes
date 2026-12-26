import type { ChatBridge, ChatChannel } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconDots, IconPlugConnected, IconPlus } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Badge, Button, DropdownMenu, Spinner, useConfirm, useFormat, useToast } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CopyField } from '~/components/CopyField';
import { useCan } from '~/modules/auth/session';
import { BridgeSetup } from './BridgeSetup';
import { PanelEmpty } from './PanelEmpty';
import { PROVIDERS } from './providers';
import { useBridges, useChatAction } from './useChat';

const STATUS_VARIANTS = { active: 'success', paused: 'secondary', failing: 'destructive' } as const;

const BridgeMenu = ({ bridge }: { bridge: ChatBridge }) => {
  const { t } = useTranslation('chat');
  const canManage = useCan()('integrations.manage');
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
        {canManage && bridge.direction !== 'inbound' && (
          <DropdownMenu.Item onClick={() => test.mutate({ id: bridge.id })}>
            {t('send-test', 'Send a test message')}
          </DropdownMenu.Item>
        )}
        {(canManage || bridge.status !== 'paused') && (
          <>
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
            <DropdownMenu.Separator />
          </>
        )}
        <DropdownMenu.Item
          variant="destructive"
          onClick={() =>
            void confirm({
              message: t(
                'remove-bridge-confirm',
                'Disconnect {{name}}? The connection stays in Settings › Integrations.',
                { name: bridge.name },
              ),
            }).then(() => remove.mutate({ id: bridge.id }))
          }
        >
          {t('disconnect', 'Disconnect')}
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};

/** How messages come in: the address to paste into the app, or why they don't yet. */
const Inbound = ({ bridge }: { bridge: ChatBridge }) => {
  const { t } = useTranslation('chat');

  if (bridge.inboundStatus === 'broken')
    return (
      <p className="rounded-md bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive-text">
        {t('inbound-broken', 'Messages can’t come in: {{error}}', {
          error: bridge.inboundError ?? '',
        })}
      </p>
    );

  if (!bridge.inboundUrl) return null;

  const label =
    bridge.provider === 'slack'
      ? t('inbound-slack', 'Request URL for the app’s Event Subscriptions')
      : t('inbound-webhook', 'Address for the app’s outgoing webhook');

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-foreground">{label}</span>
      <CopyField value={bridge.inboundUrl} label={label} />
    </div>
  );
};

const BridgeRow = ({ bridge }: { bridge: ChatBridge }) => {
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
          <span className="truncate text-xs text-muted-foreground">
            {name} · {bridge.connectionName} · {directions[bridge.direction]}
          </span>
        </div>
        <Badge variant={STATUS_VARIANTS[bridge.status]} size="sm">
          {t(`status-${bridge.status}`, bridge.status)}
        </Badge>
        <BridgeMenu bridge={bridge} />
      </div>
      {bridge.lastError && bridge.status === 'failing' && (
        <p className="rounded-md bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive-text">
          {bridge.lastError}
        </p>
      )}
      <Inbound bridge={bridge} />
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
  const canManage = useCan()('integrations.manage');
  const bridges = useBridges(channel.id, true);
  const [adding, setAdding] = useState(false);
  const list = bridges.data?.data ?? [];

  if (canManage && adding)
    return (
      <div className="flex flex-col gap-4 p-4">
        <BridgeSetup
          channel={channel}
          onCancel={() => setAdding(false)}
          onDone={() => setAdding(false)}
        />
      </div>
    );

  return (
    <div className="flex flex-col gap-4 p-4">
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
            'Bridge this channel to Slack, Discord, Telegram or any app with webhooks, through the connections in Settings › Integrations: messages cross both ways, under each writer’s name.',
          )}
        />
      )}
      <ul className="flex flex-col gap-2">
        {list.map((bridge) => (
          <BridgeRow key={bridge.id} bridge={bridge} />
        ))}
      </ul>
      {canManage && !channel.archivedAt && (
        <Button variant="outline" onClick={() => setAdding(true)}>
          <IconPlus />
          {t('connect-an-app', 'Connect an app')}
        </Button>
      )}
    </div>
  );
};
