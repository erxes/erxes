import {
  AssistantAction,
  AssistantAutomation,
  AssistantMentions,
  type AssistantMessagePart,
} from '@erxes/core-contract';
import { IconTag } from '@tabler/icons-react';
import { badgeVariants, cn } from 'erxes-ui';
import { use } from 'react';
import { usePluginTitle } from '~/modules/plugins/pluginText';
import { AgentTile, PluginBadge } from './AgentParts';
import { ChatAgentContext } from './chatAgent';
import { CopyButton } from './CopyButton';
import { MessageAttachments } from './MessageAttachments';
import { MessageText } from './MessageText';
import { RecordChip } from './RecordChip';
import { senderOf, useSharedChat } from './sharedChat';
import { TeamMessage } from './TeamMessage';
import { userText } from './transcriptRows';
import { pickedRecord } from './ui/components/values';
import { WorkflowRunBanner } from './WorkflowRunBanner';

const mentionsOf = (parts: AssistantMessagePart[]) =>
  parts.flatMap((part) =>
    part.type === 'data-mentions'
      ? (AssistantMentions.safeParse(part['data']).data?.mentions ?? [])
      : [],
  );

const valueItems = (value: unknown) => {
  if (Array.isArray(value)) return value.filter((item) => typeof item === 'string');

  return typeof value === 'string' || typeof value === 'number' ? [String(value)] : [];
};

const ValueItem = ({ item }: { item: string }) => {
  const picked = pickedRecord(item);

  if (!picked) return <span>{item}</span>;

  if (picked.kind === 'tag') {
    return (
      <span className={cn(badgeVariants({ variant: 'secondary' }), 'max-w-full')}>
        <IconTag aria-hidden className="size-3 shrink-0" />
        <span className="truncate">{picked.name || picked.id}</span>
      </span>
    );
  }

  return <RecordChip type={picked.kind} id={picked.id} label={picked.name || picked.id} />;
};

const nameOf = (key: string) => {
  const words = key
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .toLowerCase();

  return words.charAt(0).toUpperCase() + words.slice(1);
};

const valuesOf = (parts: AssistantMessagePart[]) =>
  parts
    .flatMap((part) =>
      part.type === 'data-action'
        ? Object.entries(AssistantAction.safeParse(part['data']).data?.context ?? {})
        : [],
    )
    .map(([key, value]) => ({ name: nameOf(key), items: valueItems(value) }))
    .filter(({ items }) => items.length > 0);

const ActionValues = ({ parts }: { parts: AssistantMessagePart[] }) => {
  const values = valuesOf(parts);

  if (!values.length) return null;

  return (
    <dl className="flex max-w-5/6 flex-col gap-1 rounded-xl border border-border/60 bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
      {values.map(({ name, items }) => (
        <div key={name} className="flex items-center justify-between gap-3">
          <dt className="shrink-0">{name}</dt>
          <dd className="flex min-w-0 flex-wrap justify-end gap-1 break-words text-foreground">
            {items.map((item) => (
              <ValueItem key={item} item={item} />
            ))}
          </dd>
        </div>
      ))}
    </dl>
  );
};

const automationOf = (parts: AssistantMessagePart[]) =>
  parts.flatMap((part) =>
    part.type === 'data-automation' ? (AssistantAutomation.safeParse(part['data']).data ?? []) : [],
  )[0];

/** Who posted a message on the member's side when it was not the member: the plugin, by its tile. */
const PostedBy = ({ plugin }: { plugin: string }) => {
  const agent = use(ChatAgentContext);
  const title = usePluginTitle()(plugin);

  return (
    <span className="flex max-w-5/6 items-center gap-1.5">
      <AgentTile agent={agent?.plugin === plugin ? agent : { icon: null }} size="sm" />
      <PluginBadge agent={{ pluginTitle: title }} />
    </span>
  );
};

export const UserMessage = ({
  parts,
  postedBy,
}: {
  parts: AssistantMessagePart[];
  postedBy: string | null;
}) => {
  const text = userText(parts);
  const automation = automationOf(parts);
  const shared = useSharedChat();

  if (automation) return <WorkflowRunBanner automation={automation} prompt={text} />;

  if (shared && !postedBy) {
    return (
      <TeamMessage
        sender={senderOf(parts) ?? shared.starter}
        parts={parts}
        text={text}
        words={<MessageText text={text} mentions={mentionsOf(parts)} />}
      >
        <ActionValues parts={parts} />
      </TeamMessage>
    );
  }

  return (
    <div className="flex flex-col items-end gap-1.5">
      {postedBy && <PostedBy plugin={postedBy} />}
      <MessageAttachments parts={parts} />
      {text && (
        <div className="group flex w-full items-center justify-end gap-1.5">
          <div className="flex opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
            <CopyButton text={text} />
          </div>
          <p
            className={cn(
              'flex max-w-5/6 items-center gap-1.5 rounded-3xl border px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words @xl/chat:text-lg @xl/chat:leading-6',
              postedBy ? 'border-dashed bg-background' : 'border-transparent bg-muted',
            )}
          >
            <span className="min-w-0">
              <MessageText text={text} mentions={mentionsOf(parts)} />
            </span>
          </p>
        </div>
      )}
      <ActionValues parts={parts} />
    </div>
  );
};
