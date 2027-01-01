import { CHAT_BODY_MAX } from '@erxes/core-contract/chatLimits';
import { IconLock } from '@tabler/icons-react';
import { cn, IconTip } from 'erxes-ui';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AgentBloub } from '~/modules/assistant/AgentBloub';
import { AssistantAvatar } from '~/modules/assistant/AssistantAvatar';
import { Composer, type ComposerMessage } from '~/modules/assistant/Composer';
import { KeyNotice } from '~/modules/assistant/EmptyState';
import { useAttachments } from '~/modules/assistant/useAttachments';
import { useModelRun } from '~/modules/assistant/useModelRun';
import { HOME_NS } from '../i18n';
import type { Employee } from '../useEmployees';

/** As many as a phone's box holds in a line; the rest open. */
const FACES = 4;

/** A face to ask by; the picked one says its name. */
const Face = ({
  name,
  picked,
  onPick,
  children,
}: {
  name: string;
  picked: boolean;
  onPick: () => void;
  children: ReactNode;
}) => {
  const { t } = useTranslation(HOME_NS);

  return (
    <IconTip label={name}>
      <button
        type="button"
        aria-pressed={picked}
        aria-label={t('ask.one', { name })}
        onClick={onPick}
        className={cn(
          'inline-flex h-8 shrink-0 cursor-pointer items-center rounded-full px-0.5 text-sm font-medium transition-colors outline-none focus-visible:shadow-focus',
          picked ? 'bg-foreground/7' : 'hover:bg-foreground/5',
        )}
      >
        {children}
        <span aria-hidden className="home-face-name">
          <span className="overflow-hidden whitespace-nowrap">
            <span className="pr-2 pl-1">{name}</span>
          </span>
        </span>
      </button>
    </IconTip>
  );
};

/** One box to ask, with the faces of who can answer in it. */
export const HomeAsk = ({
  employees,
  picked,
  onPick,
  onSend,
}: {
  employees: Employee[];
  /** The AI employee who answers; null is the assistant. */
  picked: Employee | null;
  onPick: (id: string | null) => void;
  onSend: (message: ComposerMessage) => void;
}) => {
  const { t } = useTranslation(HOME_NS);
  const [all, setAll] = useState(false);
  const { noKey } = useModelRun();
  const attachments = useAttachments();
  const rest = employees.length - FACES;

  const faces = employees.length > 0 && !noKey && (
    <fieldset aria-label={t('ask.who')} className="flex min-w-0 flex-wrap items-center gap-0.5">
      <Face name={t('rail.assistant')} picked={picked === null} onPick={() => onPick(null)}>
        <span className="grid size-7 place-items-center">
          <AssistantAvatar size={24} state="idle" />
        </span>
      </Face>
      {employees.slice(0, all ? undefined : FACES).map(({ id, name, look, dot }) => (
        <Face key={id} name={name} picked={picked?.id === id} onPick={() => onPick(id)}>
          <AgentBloub appearance={look} size="sm" dot={dot} />
        </Face>
      ))}
      {!all && rest > 0 && (
        <button
          type="button"
          aria-label={t('ask.more', { rest })}
          onClick={() => setAll(true)}
          className="h-8 cursor-pointer rounded-full px-2 text-sm text-muted-foreground tabular-nums transition-colors outline-none hover:bg-foreground/5 hover:text-foreground focus-visible:shadow-focus"
        >
          +{rest}
        </button>
      )}
    </fieldset>
  );

  return (
    <div className="flex w-full flex-col items-center gap-3">
      <Composer
        open
        place="tile"
        roomy
        model={null}
        agentName={picked?.name ?? null}
        placeholder={picked ? undefined : t('ask.placeholder')}
        bodyMax={picked ? CHAT_BODY_MAX : undefined}
        busy={false}
        block={noKey ? 'no-key' : null}
        blockShown={false}
        page={null}
        attachments={attachments}
        to={faces}
        onHidePage={() => undefined}
        onSend={onSend}
        onStop={() => ''}
      />
      {noKey && <KeyNotice />}
      {/* Holds its line, so a pick moves nothing. */}
      <p className="flex h-4 items-center gap-1.5 text-xs text-muted-foreground">
        {picked && (
          <>
            <IconLock aria-hidden className="size-3.5" />
            {t('ask.private')}
          </>
        )}
      </p>
    </div>
  );
};
