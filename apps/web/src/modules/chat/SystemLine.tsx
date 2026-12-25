import type { ChatMessage, User } from '@erxes/core-contract';
import {
  IconArchive,
  IconArrowBackUp,
  IconDoorExit,
  IconHash,
  IconLink,
  IconLinkOff,
  IconPencil,
  IconPhone,
  IconPhoneX,
  IconPhoto,
  IconSpeakerphone,
  IconUserMinus,
  IconUserPlus,
} from '@tabler/icons-react';
import { memberName, useFormat } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { clock } from './clock';
import { PROVIDERS } from './providers';

/** Each line's mark and its English words (`line-<word>` in the chat locales). */
const LINES = {
  created: { icon: IconHash, text: '{{who}} started this chat' },
  joined: { icon: IconUserPlus, text: '{{who}} joined' },
  left: { icon: IconDoorExit, text: '{{who}} left' },
  added: { icon: IconUserPlus, text: '{{who}} added {{people}}' },
  removed: { icon: IconUserMinus, text: '{{who}} removed {{people}}' },
  renamed: { icon: IconPencil, text: '{{who}} renamed it to {{detail}}' },
  photo: { icon: IconPhoto, text: '{{who}} changed the picture' },
  topic: { icon: IconSpeakerphone, text: '{{who}} set the topic: {{detail}}' },
  archived: { icon: IconArchive, text: '{{who}} archived the channel' },
  restored: { icon: IconArrowBackUp, text: '{{who}} restored the channel' },
  bridged: { icon: IconLink, text: '{{who}} connected {{detail}}' },
  unbridged: { icon: IconLinkOff, text: '{{who}} disconnected {{detail}}' },
};

const isLine = (word: string): word is keyof typeof LINES => word in LINES;

/** `voice 184` (seconds) or `voice missed`: how a call went. */
const useCallLine = () => {
  const { t } = useTranslation('chat');

  return (detail: string) => {
    const [kind, outcome] = detail.split(' ');

    const name = kind === 'video' ? t('video-call', 'Video call') : t('voice-call', 'Voice call');

    return outcome === 'missed'
      ? { icon: IconPhoneX, text: t('line-call-missed', '{{name}}, no answer', { name }) }
      : { icon: IconPhone, text: `${name}, ${clock(Number(outcome))}` };
  };
};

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
  const callLine = useCallLine();
  const who = message.person?.name ?? message.person?.email ?? t('someone', 'Someone');

  const lineOf = (known: keyof typeof LINES) => ({
    icon: LINES[known].icon,
    text: t(`line-${known}`, {
      defaultValue: LINES[known].text,
      who,
      detail: known === 'bridged' || known === 'unbridged' ? appName(detail) : detail,
      people: namesOf(message.mentions, members),
    }),
  });

  if (word !== 'call' && !isLine(word)) return null;

  const { icon: Icon, text } = word === 'call' ? callLine(detail) : lineOf(word);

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
