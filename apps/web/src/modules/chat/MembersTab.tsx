import type { ChatChannel, ChatChannelMember } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconDots, IconSparkles, IconUserPlus } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Badge, Button, DropdownMenu, Spinner } from 'erxes-ui';
import { useAtom } from 'jotai';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '~/modules/auth/session';
import { chatAddingState } from './chatState';
import { PeoplePicker } from './PeoplePicker';
import { PersonAvatar } from './PersonAvatar';
import { mayAddPeople, useChatAction, useMembers } from './useChat';

const ROLES = ['owner', 'admin', 'member'] as const;

const MemberMenu = ({ channel, member }: { channel: ChatChannel; member: ChatChannelMember }) => {
  const { t } = useTranslation('chat');
  const { refresh, failed } = useChatAction();
  const options = { onSuccess: refresh, onError: failed };
  const role = useMutation(orpc.chat.updateMember.mutationOptions(options));
  const remove = useMutation(orpc.chat.removeMember.mutationOptions(options));
  const agent = member.person.kind === 'agent';

  const labels = {
    owner: t('make-owner', 'Make owner'),
    admin: t('make-admin', 'Make admin'),
    member: t('make-member', 'Make member'),
  };

  const removable = channel.kind !== 'direct' && (!channel.isDefault || agent);

  if (!removable && (agent || channel.kind !== 'channel')) return null;

  return (
    <DropdownMenu>
      <DropdownMenu.Trigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="opacity-0 group-hover/member:opacity-100 data-popup-open:opacity-100"
            aria-label={t('member-actions', 'Member actions')}
          />
        }
      >
        <IconDots />
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end">
        {channel.kind === 'channel' &&
          !agent &&
          ROLES.filter((next) => next !== member.role).map((next) => (
            <DropdownMenu.Item
              key={next}
              onClick={() => role.mutate({ id: channel.id, userId: member.userId, role: next })}
            >
              {labels[next]}
            </DropdownMenu.Item>
          ))}
        {removable && (
          <DropdownMenu.Item
            variant="destructive"
            onClick={() => remove.mutate({ id: channel.id, userId: member.userId })}
          >
            {t('remove-from-channel', 'Remove from channel')}
          </DropdownMenu.Item>
        )}
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};

const AddPicker = ({
  channel,
  kind,
  present,
  onDone,
}: {
  channel: ChatChannel;
  kind: 'member' | 'agent';
  present: string[];
  onDone: () => void;
}) => {
  const { t } = useTranslation('chat');
  const { refresh } = useChatAction();
  const [people, setPeople] = useState<string[]>([]);

  const add = useMutation(
    orpc.chat.addMembers.mutationOptions({
      onSuccess: () => {
        void refresh();
        onDone();
      },
    }),
  );

  return (
    <div className="flex flex-col gap-2">
      <PeoplePicker value={people} onValueChange={setPeople} exclude={present} kind={kind} />
      {add.isError && (
        <p role="alert" className="text-xs text-destructive-text">
          {messageOf(add.error)}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onDone}>
          {t('cancel', 'Cancel')}
        </Button>
        <Button
          size="sm"
          disabled={!people.length || add.isPending}
          onClick={() => add.mutate({ id: channel.id, userIds: people })}
        >
          {t('add', 'Add')}
        </Button>
      </div>
    </div>
  );
};

const AddButtons = ({ channel, present }: { channel: ChatChannel; present: string[] }) => {
  const { t } = useTranslation('chat');
  const [adding, setAdding] = useAtom(chatAddingState);

  if (adding)
    return (
      <AddPicker
        key={adding}
        channel={channel}
        kind={adding}
        present={present}
        onDone={() => setAdding(null)}
      />
    );

  return (
    <div className="grid grid-cols-2 gap-2">
      <Button variant="outline" onClick={() => setAdding('member')}>
        <IconUserPlus />
        {t('add-people', 'Add people')}
      </Button>
      <Button variant="outline" onClick={() => setAdding('agent')}>
        <IconSparkles />
        {t('add-agent', 'Add AI employee')}
      </Button>
    </div>
  );
};

const MemberRow = ({ channel, member }: { channel: ChatChannel; member: ChatChannelMember }) => {
  const { t } = useTranslation('chat');
  const { user } = useSession();

  return (
    <li className="group/member flex items-center gap-2.5 rounded-md px-1.5 py-1.5 hover:bg-accent">
      <span className="flex size-8 shrink-0 items-center justify-center">
        <PersonAvatar person={member.person} face="sm" className="size-8" />
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
        {member.person.name ?? member.person.email}
        {member.userId === user.id && (
          <span className="ml-1 font-normal text-muted-foreground">{t('you-tag', '(you)')}</span>
        )}
      </span>
      {member.role !== 'member' && (
        <Badge variant="secondary" size="sm">
          {member.role === 'owner' ? t('owner', 'Owner') : t('admin', 'Admin')}
        </Badge>
      )}
      {channel.canManage && member.userId !== user.id && (
        <MemberMenu channel={channel} member={member} />
      )}
    </li>
  );
};

const Group = ({
  channel,
  title,
  members,
}: {
  channel: ChatChannel;
  title: string;
  members: ChatChannelMember[];
}) =>
  members.length > 0 && (
    <section className="flex flex-col gap-1">
      <h3 className="px-1.5 text-xs font-medium text-muted-foreground">
        {title}
        <span className="ml-1 tabular-nums">{members.length}</span>
      </h3>
      <ul className="flex flex-col">
        {members.map((member) => (
          <MemberRow key={member.userId} channel={channel} member={member} />
        ))}
      </ul>
    </section>
  );

/** Who is in the conversation, their roles, and adding or removing people. */
export const MembersTab = ({ channel }: { channel: ChatChannel }) => {
  const { t } = useTranslation('chat');
  const members = useMembers(channel.id);
  const list = members.data?.data ?? [];

  return (
    <div className="flex flex-col gap-4 p-4">
      {mayAddPeople(channel) && (
        <AddButtons channel={channel} present={list.map((member) => member.userId)} />
      )}
      {members.isPending && <Spinner className="self-center" />}
      {members.isError && (
        <p role="alert" className="text-sm text-destructive-text">
          {messageOf(members.error)}
        </p>
      )}
      <Group
        channel={channel}
        title={t('ai-employees', 'AI employees')}
        members={list.filter((member) => member.person.kind === 'agent')}
      />
      <Group
        channel={channel}
        title={t('people', 'People')}
        members={list.filter((member) => member.person.kind !== 'agent')}
      />
    </div>
  );
};
