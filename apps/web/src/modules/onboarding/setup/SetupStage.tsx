import type { AssistantAction } from '@erxes/core-contract';
import { IconRefresh } from '@tabler/icons-react';
import { Button, Spinner } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { isApiError } from '@erxes/core-contract/client';
import { QueryState } from '~/components/QueryState';
import { TranscriptFooter } from '~/modules/assistant/Conversation';
import { Markdown } from '~/modules/assistant/Markdown';
import { Reply, type ReplyState } from '~/modules/assistant/Reply';
import { type ActivityRow, liveLabel, liveStep } from '~/modules/assistant/stepLabels';
import { ThinkingLine } from '~/modules/assistant/ThinkingLine';
import type { TranscriptRow } from '~/modules/assistant/transcriptRows';
import type { UiStage } from '~/modules/assistant/ui/host';
import type { Attachments } from '~/modules/assistant/useAttachments';
import type { useConversation } from '~/modules/assistant/useConversation';
import { useSession } from '~/modules/auth/session';
import { useOnboardingFlow } from '../flow';
import { ONBOARDING_NS } from '../i18n';
import {
  type AssistantMessage,
  asks,
  latestReply,
  planSource,
  textRows,
  uiRows,
} from './stageReply';

type View = ReturnType<typeof useConversation>;

type Actions = View['actions'];

const threadMissing = (view: View, threadId: string | null) =>
  threadId !== null &&
  [view.thread.error, view.watch.error, view.sendError].some((error) =>
    isApiError(error, 'NOT_FOUND'),
  );

const Notice = ({
  text,
  action,
  onClick,
}: {
  text: string;
  action: string;
  onClick: () => void;
}) => (
  <div role="alert" className="m-auto flex flex-col items-center gap-4 text-center">
    <p className="text-lg font-medium">{text}</p>
    <Button variant="outline" onClick={onClick}>
      <IconRefresh />
      {action}
    </Button>
  </div>
);

const Stopped = ({ view, onResume }: { view: View; onResume: () => void }) => {
  const { t } = useTranslation(ONBOARDING_NS);

  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-2xl leading-tight font-semibold tracking-tight">{t('setup-stopped')}</h2>
      <TranscriptFooter view={view} resume={{ label: t('resume'), onClick: onResume }} />
    </div>
  );
};

const isActivity = (row: TranscriptRow): row is ActivityRow =>
  row.kind === 'thinking' || row.kind === 'steps';

const Working = ({ reply }: { reply: AssistantMessage | null }) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const { t: tAssistant } = useTranslation('assistant');
  const { organization } = useSession();
  const { working } = useOnboardingFlow();
  const activity = reply?.rows.filter(isActivity) ?? [];

  return (
    <div aria-busy className="flex flex-col gap-4">
      <h2 className="text-2xl leading-tight font-semibold tracking-tight">
        {t(working, { organization: organization.name })}
      </h2>
      <p className="text-sm text-muted-foreground">
        <ThinkingLine label={liveLabel(activity, tAssistant)} step={liveStep(activity)} />
      </p>
    </div>
  );
};

const StageReply = ({
  message,
  state,
  actions,
  stage,
}: {
  message: AssistantMessage;
  state: ReplyState;
  actions: Actions;
  stage: UiStage;
}) => {
  const drawn = uiRows(message);

  if (drawn.length === 0) {
    const prose = textRows(message).at(-1);

    return prose ? (
      <div className="text-lg">
        <Markdown text={prose.text} streaming={prose.streaming} />
      </div>
    ) : null;
  }

  return (
    <div className="flex flex-col gap-8">
      {drawn.map((row) => (
        <Reply
          key={row.key}
          text={row.text}
          state={{ ...state, streaming: row.streaming }}
          actions={actions}
          stage={stage}
        />
      ))}
    </div>
  );
};

const unavailable = (
  view: View,
  threadId: string | null,
  onReset: () => void,
  t: (key: string) => string,
) => {
  if (threadMissing(view, threadId)) {
    return <Notice text={t('thread-missing')} action={t('start-fresh')} onClick={onReset} />;
  }

  if (view.thread.isError) {
    return (
      <QueryState query={view.thread} className="m-auto">
        {() => null}
      </QueryState>
    );
  }

  return view.loaded ? null : <Spinner className="m-auto" />;
};

export const SetupStage = ({
  view,
  threadId,
  running,
  attachments,
  plan,
  done,
  onResume,
  onReset,
}: {
  view: View;
  threadId: string | null;
  running: boolean;
  attachments: Attachments;
  plan: HTMLElement | null;
  done: React.ReactNode;
  onResume: () => void;
  onReset: () => void;
}) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const { organization } = useSession();
  const { ready } = useOnboardingFlow();
  const blocked = unavailable(view, threadId, onReset, t);

  if (blocked) return blocked;

  const { messages } = view.transcript;
  const reply = latestReply(messages);
  const source = planSource(messages);
  const stage = { plan, files: attachments };
  const failed = !running && Boolean(view.sendError ?? view.watch.error ?? view.transcript.failure);
  const asking = asks(reply);

  const actions = {
    ...view.actions,
    busy: view.actions.busy || attachments.uploading,
    onAction: (action: AssistantAction, label: string) => {
      view.actions.onAction(action, label, attachments.files);

      if (attachments.files.length > 0) attachments.clear();
    },
  };

  const state = {
    streaming: false,
    working: running,
    live: !running && !actions.busy,
    superseded: false,
  };

  return (
    <>
      {source && source !== reply && (
        <div hidden>
          <StageReply
            message={source}
            state={{ ...state, live: false }}
            actions={actions}
            stage={stage}
          />
        </div>
      )}
      {failed && <Stopped view={view} onResume={onResume} />}
      {!failed && running && !asking && <Working reply={reply} />}
      {!failed && !running && !asking && (
        <h2 className="mb-8 text-2xl leading-tight font-semibold tracking-tight">
          {t(ready, { organization: organization.name })}
        </h2>
      )}
      {!failed && reply && (asking || !running) && (
        <StageReply message={reply} state={state} actions={actions} stage={stage} />
      )}
      {!failed && !running && !asking && done}
    </>
  );
};
