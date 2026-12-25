import type { ChatChannel } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { useMutation } from '@tanstack/react-query';
import { Button, Input, Label, Select, Textarea, useFormat } from 'erxes-ui';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ConversationActions } from './ConversationActions';
import { channelSlug } from './CreateChannelDialog';
import { useChatAction } from './useChat';

const NOTIFY = ['all', 'mentions', 'none'] as const;

const isNotify = (value: unknown): value is (typeof NOTIFY)[number] =>
  NOTIFY.some((level) => level === value);

const wordsOf = ({ name, topic, description }: ChatChannel) => ({
  name: name ?? '',
  topic: topic ?? '',
  description: description ?? '',
});

/** Name, topic and description: editable by those who run the channel, or anyone in a group. */
const ConversationFields = ({ channel }: { channel: ChatChannel }) => {
  const { t } = useTranslation('chat');
  const ids = { name: useId(), topic: useId(), description: useId() };
  const { refresh, failed } = useChatAction();
  const saved = wordsOf(channel);
  const [draft, setDraft] = useState(saved);

  const update = useMutation(
    orpc.chat.update.mutationOptions({ onSuccess: refresh, onError: failed }),
  );

  const editable = channel.canManage && !channel.archivedAt;
  // A group may go without a name: it reads as its people then.
  const nameless = channel.kind === 'group' && !channel.name;

  const changed =
    draft.name !== saved.name ||
    draft.topic !== saved.topic ||
    draft.description !== saved.description;

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        update.mutate({ id: channel.id, ...draft, name: draft.name || undefined });
      }}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={ids.name}>{t('name', 'Name')}</Label>
        <Input
          id={ids.name}
          value={draft.name}
          disabled={!editable || channel.isDefault}
          onChange={({ target }) =>
            setDraft({
              ...draft,
              name: channel.kind === 'channel' ? channelSlug(target.value) : target.value,
            })
          }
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
          disabled={update.isPending || (!draft.name.trim() && !nameless)}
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

/** What a conversation is, how the member follows it, and what they may do with it. */
export const AboutTab = ({ channel }: { channel: ChatChannel }) => {
  const { t } = useTranslation('chat');
  const format = useFormat();

  return (
    <div className="flex flex-col gap-5 p-4">
      {channel.kind !== 'direct' && <ConversationFields channel={channel} />}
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
        {channel.isDefault && (
          <>
            <dt className="text-muted-foreground">{t('default-channel', 'Default channel')}</dt>
            <dd className="text-foreground">{t('default-channel-note', 'Everyone is in it')}</dd>
          </>
        )}
        <dt className="text-muted-foreground">{t('created', 'Created')}</dt>
        <dd className="text-foreground">{format.date(channel.createdAt)}</dd>
      </dl>
      <NotifyChoice channel={channel} />
      <ConversationActions channel={channel} />
    </div>
  );
};
