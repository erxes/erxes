import type { ChatMessage, User } from '@erxes/core-contract';
import {
  IconArchive,
  IconArrowBackUp,
  IconDoorExit,
  IconHash,
  IconLink,
  IconLinkOff,
  IconPencil,
  IconSpeakerphone,
  IconUserMinus,
  IconUserPlus,
} from '@tabler/icons-react';
import { memberName, useFormat } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PROVIDERS } from './providers';

const ICONS = {
  created: IconHash,
  joined: IconUserPlus,
  left: IconDoorExit,
  added: IconUserPlus,
  removed: IconUserMinus,
  renamed: IconPencil,
  topic: IconSpeakerphone,
  archived: IconArchive,
  restored: IconArrowBackUp,
  bridged: IconLink,
  unbridged: IconLinkOff,
};

const isLine = (word: string): word is keyof typeof ICONS => word in ICONS;

/** `added Dana, Bold`: the names of the people a line was about. */
const namesOf = (ids: string[], members: Map<string, User>) =>
  ids
    .map((id) => {
      const member = members.get(id);

      return member ? memberName(member) : '';
    })
    .filter(Boolean)
    .join(', ');

const isProvider = (word: string): word is keyof typeof PROVIDERS => word in PROVIDERS;

const appName = (detail: string) => (isProvider(detail) ? PROVIDERS[detail].name : detail);

/** Core's own line in a conversation: someone joined, renamed it, bridged it. */
export const SystemLine = ({
  message,
  members,
}: {
  message: ChatMessage;
  members: Map<string, User>;
}) => {
  const { t } = useTranslation('chat');
  const format = useFormat();
  const [word = '', ...rest] = message.body.split(' ');
  const detail = rest.join(' ');
  const who = message.person?.name ?? message.person?.email ?? t('someone', 'Someone');

  if (!isLine(word)) return null;

  const Icon = ICONS[word];

  const text = t(`line-${word}`, {
    defaultValue: word,
    who,
    detail: word === 'bridged' || word === 'unbridged' ? appName(detail) : detail,
    people: namesOf(message.mentions, members),
  });

  return (
    <div className="flex items-center gap-2 px-5 py-1.5 text-xs text-muted-foreground">
      <span className="flex w-9 shrink-0 justify-center">
        <Icon className="size-3.5" />
      </span>
      <span className="min-w-0 truncate">{text}</span>
      <time dateTime={message.createdAt} className="shrink-0 tabular-nums">
        {format.time(message.createdAt)}
      </time>
    </div>
  );
};
