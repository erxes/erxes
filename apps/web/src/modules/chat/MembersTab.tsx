import type { ChatChannel, ChatChannelMember } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconDots, IconUserPlus } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Badge, Button, DropdownMenu, Spinner } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { UserAvatar } from '~/components/UserAvatar';
import { useSession } from '~/modules/auth/session';
import { PeoplePicker } from './PeoplePicker';
import { useChatAction, useMembers } from './useChat';

const ROLES = ['owner', 'admin', 'member'] as const;

const MemberMenu = ({ channel, member }: { channel: ChatChannel; member: ChatChannelMember }) => {
  const { t } = useTranslation('chat');
  const { refresh, failed } = useChatAction();
  const options = { onSuccess: refresh, onError: failed };
  const role = useMutation(orpc.chat.updateMember.mutationOptions(options));
  const remove = useMutation(orpc.chat.removeMember.mutationOptions(options));

  const labels = {
    owner: t('make-owner', 'Make owner'),
    admin: t('make-admin', 'Make admin'),
    member: t('make-member', 'Make member'),
  };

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
          ROLES.filter((next) => next !== member.role).map((next) => (
            <DropdownMenu.Item
              key={next}
              onClick={() => role.mutate({ id: channel.id, userId: member.userId, role: next })}
            >
              {labels[next]}
            </DropdownMenu.Item>
          ))}
        {!channel.isDefault && channel.kind !== 'direct' && (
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

const AddPeople = ({ channel, present }: { channel: ChatChannel; present: string[] }) => {
  const { t } = useTranslation('chat');
  const { refresh } = useChatAction();
  const [open, setOpen] = useState(false);
  const [people, setPeople] = useState<string[]>([]);

  const add = useMutation(
    orpc.chat.addMembers.mutationOptions({
      onSuccess: () => {
        void refresh();
        setPeople([]);
        setOpen(false);
      },
    }),
  );

  if (!open)
    return (
      <Button variant="outline" className="w-full" onClick={() => setOpen(true)}>
        <IconUserPlus />
        {t('add-people', 'Add people')}
      </Button>
    );

  return (
    <div className="flex flex-col gap-2">
      <PeoplePicker value={people} onValueChange={setPeople} exclude={present} />
      {add.isError && (
        <p role="alert" className="text-xs text-destructive-text">
          {messageOf(add.error)}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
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

/** Who is in the conversation, their roles, and adding or removing people. */
export const MembersTab = ({ channel }: { channel: ChatChannel }) => {
  const { t } = useTranslation('chat');
  const { user } = useSession();
  const members = useMembers(channel.id);
  const list = members.data?.data ?? [];

  const mayAdd =
    !channel.archivedAt &&
    channel.kind !== 'direct' &&
    (channel.canManage || (channel.visibility === 'public' && Boolean(channel.membership)));

  return (
    <div className="flex flex-col gap-3 p-4">
      {mayAdd && <AddPeople channel={channel} present={list.map((member) => member.userId)} />}
      {members.isPending && <Spinner className="self-center" />}
      {members.isError && (
        <p role="alert" className="text-sm text-destructive-text">
          {messageOf(members.error)}
        </p>
      )}
      <ul className="flex flex-col">
        {list.map((member) => (
          <li
            key={member.userId}
            className="group/member flex items-center gap-2.5 rounded-md px-1.5 py-1.5 hover:bg-accent"
          >
            <UserAvatar
              name={member.person.name ?? member.person.email ?? ''}
              src={member.person.avatarUrl}
              ai={member.person.kind === 'agent'}
              className="size-8"
            />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-medium text-foreground">
                {member.person.name ?? member.person.email}
                {member.userId === user.id && (
                  <span className="ml-1 font-normal text-muted-foreground">
                    {t('you-tag', '(you)')}
                  </span>
                )}
              </span>
              {member.person.kind === 'agent' && (
                <span className="text-xs text-muted-foreground">
                  {t('ai-employee', 'AI employee')}
                </span>
              )}
            </div>
            {member.role !== 'member' && (
              <Badge variant="secondary" size="sm">
                {member.role === 'owner' ? t('owner', 'Owner') : t('admin', 'Admin')}
              </Badge>
            )}
            {channel.canManage && member.userId !== user.id && (
              <MemberMenu channel={channel} member={member} />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
};
