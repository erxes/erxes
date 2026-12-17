import type { ChatChannel } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import {
  IconArchive,
  IconArrowBackUp,
  IconDoorExit,
  IconEyeOff,
  IconTrash,
} from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, Input, Label, Select, Textarea, useConfirm, useFormat } from 'erxes-ui';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { channelSlug } from './CreateChannelDialog';
import { useChatAction } from './useChat';

const NOTIFY = ['all', 'mentions', 'none'] as const;

const isNotify = (value: unknown): value is (typeof NOTIFY)[number] =>
  NOTIFY.some((level) => level === value);

/** Name, topic and description: editable by those who run the channel. */
const ChannelFields = ({ channel }: { channel: ChatChannel }) => {
  const { t } = useTranslation('chat');
  const ids = { name: useId(), topic: useId(), description: useId() };
  const { refresh, failed } = useChatAction();

  const [draft, setDraft] = useState({
    name: channel.name ?? '',
    topic: channel.topic ?? '',
    description: channel.description ?? '',
  });

  const update = useMutation(
    orpc.chat.update.mutationOptions({ onSuccess: refresh, onError: failed }),
  );

  const editable = channel.canManage && !channel.archivedAt;

  const changed =
    draft.name !== (channel.name ?? '') ||
    draft.topic !== (channel.topic ?? '') ||
    draft.description !== (channel.description ?? '');

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        update.mutate({ id: channel.id, ...draft });
      }}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={ids.name}>{t('name', 'Name')}</Label>
        <Input
          id={ids.name}
          value={draft.name}
          disabled={!editable || channel.isDefault}
          onChange={(event) => setDraft({ ...draft, name: channelSlug(event.target.value) })}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={ids.topic}>{t('topic', 'Topic')}</Label>
        <Input
          id={ids.topic}
          value={draft.topic}
          disabled={!editable}
          placeholder={t('topic-placeholder', 'What the team talks about here now')}
          onChange={(event) => setDraft({ ...draft, topic: event.target.value })}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={ids.description}>{t('description-label', 'Description')}</Label>
        <Textarea
          id={ids.description}
          rows={3}
          value={draft.description}
          disabled={!editable}
          onChange={(event) => setDraft({ ...draft, description: event.target.value })}
        />
      </div>
      {editable && changed && (
        <Button
          type="submit"
          size="sm"
          className="self-end"
          disabled={update.isPending || !draft.name}
        >
          {t('save', 'Save')}
        </Button>
      )}
    </form>
  );
};

const NotifyChoice = ({ channel }: { channel: ChatChannel }) => {
  const { t } = useTranslation('chat');
  const { refresh, failed } = useChatAction();

  const set = useMutation(
    orpc.chat.updateMembership.mutationOptions({ onSuccess: refresh, onError: failed }),
  );

  const labels = {
    all: t('notify-all', 'Every message'),
    mentions: t('notify-mentions', 'Only @mentions'),
    none: t('notify-none', 'Nothing'),
  };

  if (!channel.membership) return null;

  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm text-foreground">{t('notify', 'Notify me of')}</span>
      <Select
        value={channel.membership.notify}
        onValueChange={(notify) => {
          if (isNotify(notify)) set.mutate({ id: channel.id, notify });
        }}
      >
        <Select.Trigger className="w-44" aria-label={t('notify', 'Notify me of')}>
          <Select.Value>{labels[channel.membership.notify]}</Select.Value>
        </Select.Trigger>
        <Select.Content>
          {NOTIFY.map((level) => (
            <Select.Item key={level} value={level}>
              {labels[level]}
            </Select.Item>
          ))}
        </Select.Content>
      </Select>
    </div>
  );
};

/** Leaving, hiding, archiving and deleting, each where it applies. */
const ChannelActions = ({ channel }: { channel: ChatChannel }) => {
  const { t } = useTranslation('chat');
  const navigate = useNavigate();
  const { confirm } = useConfirm();
  const { refresh, failed } = useChatAction();

  const away = () => {
    void refresh();
    void navigate(paths.chat.home);
  };

  const options = { onError: failed };
  const leave = useMutation(orpc.chat.leave.mutationOptions({ ...options, onSuccess: away }));

  const hide = useMutation(
    orpc.chat.updateMembership.mutationOptions({ ...options, onSuccess: away }),
  );

  const archive = useMutation(
    orpc.chat.archive.mutationOptions({ ...options, onSuccess: refresh }),
  );

  const remove = useMutation(orpc.chat.remove.mutationOptions({ ...options, onSuccess: away }));
  const isChannel = channel.kind === 'channel';

  return (
    <div className="flex flex-col gap-1">
      {isChannel && channel.membership && !channel.isDefault && (
        <Button
          variant="ghost"
          className="justify-start"
          onClick={() => leave.mutate({ id: channel.id })}
        >
          <IconDoorExit />
          {t('leave', 'Leave channel')}
        </Button>
      )}
      {!isChannel && (
        <Button
          variant="ghost"
          className="justify-start"
          onClick={() => hide.mutate({ id: channel.id, hidden: true })}
        >
          <IconEyeOff />
          {t('hide', 'Close conversation')}
        </Button>
      )}
      {isChannel && channel.canManage && !channel.isDefault && (
        <Button
          variant="ghost"
          className="justify-start"
          onClick={() => archive.mutate({ id: channel.id, archived: !channel.archivedAt })}
        >
          {channel.archivedAt ? <IconArrowBackUp /> : <IconArchive />}
          {channel.archivedAt ? t('restore', 'Restore channel') : t('archive', 'Archive channel')}
        </Button>
      )}
      {isChannel && channel.canManage && !channel.isDefault && (
        <Button
          variant="ghost"
          tone="destructive"
          className="justify-start"
          onClick={() =>
            void confirm({
              message: t('delete-channel-confirm', 'Delete #{{name}} and every message in it?', {
                name: channel.name,
              }),
            }).then(() => remove.mutate({ id: channel.id }))
          }
        >
          <IconTrash />
          {t('delete-channel', 'Delete channel')}
        </Button>
      )}
    </div>
  );
};

/** What a conversation is, how the member follows it, and what they may do with it. */
export const AboutTab = ({ channel }: { channel: ChatChannel }) => {
  const { t } = useTranslation('chat');
  const format = useFormat();

  return (
    <div className="flex flex-col gap-5 p-4">
      {channel.kind === 'channel' && <ChannelFields channel={channel} />}
      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 rounded-lg bg-muted/50 p-3 text-xs">
        <dt className="text-muted-foreground">{t('visibility', 'Visibility')}</dt>
        <dd className="text-foreground">
          {channel.visibility === 'public' ? t('public', 'Public') : t('private', 'Private')}
        </dd>
        {channel.kind === 'channel' && (
          <>
            <dt className="text-muted-foreground">{t('who-posts', 'Who posts')}</dt>
            <dd className="text-foreground">
              {channel.posting === 'admins'
                ? t('admins-only', 'Admins only')
                : t('everyone', 'Everyone')}
            </dd>
          </>
        )}
        <dt className="text-muted-foreground">{t('created', 'Created')}</dt>
        <dd className="text-foreground">{format.date(channel.createdAt)}</dd>
      </dl>
      <NotifyChoice channel={channel} />
      <ChannelActions channel={channel} />
    </div>
  );
};
