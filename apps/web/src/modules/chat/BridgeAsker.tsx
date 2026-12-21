import type { ChatBridge, ChatChannel } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { useMutation } from '@tanstack/react-query';
import { DropdownMenu, Label, Select } from 'erxes-ui';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { InfoTip } from '~/modules/automations/builder/Field';
import { PersonAvatar } from './PersonAvatar';
import { useChatAction, useMembers } from './useChat';

const OFF = 'off';

const SHOWN_FACES = 3;

const usePeople = (channelId: string) =>
  (useMembers(channelId).data?.data ?? []).flatMap((member) =>
    member.person.kind === 'member'
      ? [{ id: member.userId, name: member.person.name ?? member.person.email ?? '' }]
      : [],
  );

export const AsksAsField = ({
  channelId,
  value,
  onChange,
}: {
  channelId: string;
  value: string | null;
  onChange: (value: string | null) => void;
}) => {
  const { t } = useTranslation('chat');
  const id = useId();
  const people = usePeople(channelId);

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-1">
        <Label htmlFor={id}>{t('answers-as', 'AI answers as')}</Label>
        <InfoTip
          text={t('answers-as-tip', 'AI answers from this app use this teammate’s access.')}
        />
      </div>
      <Select value={value ?? OFF} onValueChange={(next) => onChange(next === OFF ? null : next)}>
        <Select.Trigger id={id}>
          <Select.Value />
        </Select.Trigger>
        <Select.Content>
          <Select.Item value={OFF}>{t('answers-off', 'Off')}</Select.Item>
          {people.map((person) => (
            <Select.Item key={person.id} value={person.id}>
              {person.name}
            </Select.Item>
          ))}
        </Select.Content>
      </Select>
    </div>
  );
};

export const AsksAsMenu = ({ bridge }: { bridge: ChatBridge }) => {
  const { t } = useTranslation('chat');
  const { refresh, failed } = useChatAction();
  const people = usePeople(bridge.channelId);

  const update = useMutation(
    orpc.chatBridges.update.mutationOptions({ onSuccess: refresh, onError: failed }),
  );

  return (
    <DropdownMenu.Sub>
      <DropdownMenu.SubTrigger>{t('answers-as', 'AI answers as')}</DropdownMenu.SubTrigger>
      <DropdownMenu.SubContent>
        <DropdownMenu.RadioGroup
          value={bridge.asksAs ?? OFF}
          onValueChange={(next: string) =>
            update.mutate({ id: bridge.id, asksAs: next === OFF ? null : next })
          }
        >
          <DropdownMenu.RadioItem value={OFF}>{t('answers-off', 'Off')}</DropdownMenu.RadioItem>
          {people.map((person) => (
            <DropdownMenu.RadioItem key={person.id} value={person.id}>
              {person.name}
            </DropdownMenu.RadioItem>
          ))}
        </DropdownMenu.RadioGroup>
      </DropdownMenu.SubContent>
    </DropdownMenu.Sub>
  );
};

export const AsksAsLine = ({ bridge, channel }: { bridge: ChatBridge; channel: ChatChannel }) => {
  const { t } = useTranslation('chat');
  const asker = usePeople(channel.id).find((person) => person.id === bridge.asksAs);

  if (!asker) return null;

  return (
    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <span className="flex -space-x-1.5">
        {channel.agents.slice(0, SHOWN_FACES).map((agent) => (
          <PersonAvatar key={agent.id} person={agent} face="xs" className="size-5" />
        ))}
      </span>
      <span className="truncate">{t('answers-as-name', 'as {{name}}', { name: asker.name })}</span>
    </span>
  );
};
