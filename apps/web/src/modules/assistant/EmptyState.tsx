import type { AssistantRecordType } from '@erxes/core-contract';
import {
  IconBolt,
  IconBuilding,
  IconFileDescription,
  IconKey,
  IconTag,
  IconUserPlus,
  IconUsersGroup,
  type Icon,
} from '@tabler/icons-react';
import { buttonVariants, cn } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { DetourLink } from '~/modules/navigation/returnTrip';
import { AssistantAvatar } from './AssistantAvatar';
import { useManagedAi } from './providers';
import { paths } from '~/lib/paths';
import { useCan } from '~/modules/auth/session';

export type Suggestion = readonly [key: string, text: string, icon: Icon];

export const GENERAL: Suggestion[] = [
  ['suggestion.new-customers', 'Which customers were added this week?', IconUserPlus],
  ['suggestion.top-companies', 'List our five most recent companies', IconBuilding],
  ['suggestion.tag', 'Which tags do we use for customers?', IconTag],
  ['suggestion.team', 'Who is on our team?', IconUsersGroup],
];

const ABOUT_RECORD: Record<AssistantRecordType, Suggestion[]> = {
  customer: [
    ['suggestion.customer-summary', 'Summarize this customer', IconFileDescription],
    ['suggestion.customer-tags', 'Which tags does this customer have?', IconTag],
  ],
  company: [
    ['suggestion.company-summary', 'Summarize this company', IconFileDescription],
    ['suggestion.company-tags', 'Which tags does this company have?', IconTag],
  ],
  member: [['suggestion.member-summary', 'Summarize this team member', IconFileDescription]],
  product: [['suggestion.product-summary', 'Summarize this product', IconFileDescription]],
  automation: [['suggestion.automation-explain', 'Explain what this automation does', IconBolt]],
};

export const KeyNotice = () => {
  const { t } = useTranslation('assistant');
  const canManage = useCan()('assistant.manage');
  const erxesAiOnly = useManagedAi();

  return (
    <div className="flex items-start gap-3 rounded-xl border border-border/60 bg-muted/50 p-3 text-left text-sm">
      <IconKey aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="flex flex-col gap-2">
        {erxesAiOnly ? (
          <p>{t('erxes-ai-unavailable', 'erxes AI is not available right now')}</p>
        ) : canManage ? (
          <>
            <p>
              {t(
                'no-provider',
                'Connect an AI provider in Integrations to start. Everyone in the organization uses it.',
              )}
            </p>
            <DetourLink
              to={paths.settings.aiIntegrations}
              className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'self-start')}
            >
              {t('connect-provider', 'Connect an AI provider')}
            </DetourLink>
          </>
        ) : (
          <p>{t('no-provider-ask', 'Ask an admin to connect an AI provider in Integrations.')}</p>
        )}
      </div>
    </div>
  );
};

export const HaloAvatar = ({ size, winking }: { size: number; winking: boolean }) => {
  const { t } = useTranslation('assistant');

  return (
    <div className="relative flex items-center justify-center">
      <span
        aria-hidden
        className="absolute -inset-5 rounded-full bg-primary/10 blur-2xl dark:bg-primary/15"
      />
      <span
        aria-hidden
        className="absolute -inset-1.5 rounded-full bg-background/60 ring-1 ring-border/40"
      />
      <span className="relative">
        <AssistantAvatar
          size={size}
          state={winking ? 'wink' : 'idle'}
          follow
          label={t('empty.avatar', 'Assistant')}
        />
      </span>
    </div>
  );
};

export const EmptyHero = ({ winking }: { winking: boolean }) => {
  const { t } = useTranslation('assistant');

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-end gap-3 px-4 pb-6 text-center">
      <HaloAvatar size={60} winking={winking} />
      <h2 className="mt-2 text-xl font-semibold tracking-tight">
        {t('empty.title', 'How can I help?')}
      </h2>
    </div>
  );
};

export const StarterCard = ({
  icon: Glyph,
  label,
  onClick,
}: {
  icon: Icon;
  label: string;
  onClick: () => void;
}) => (
  <button
    type="button"
    onClick={onClick}
    className="group flex size-full items-center gap-2.5 rounded-xl border border-border/60 bg-muted/35 px-3 py-2.5 text-left text-sm leading-snug font-medium text-foreground/90 transition-all duration-200 outline-none hover:-translate-y-px hover:border-border hover:bg-muted/70 hover:text-foreground focus-visible:shadow-focus motion-reduce:transition-none motion-reduce:hover:translate-y-0"
  >
    <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-border/50 bg-background/80 text-muted-foreground transition-colors group-hover:text-foreground">
      <Glyph aria-hidden className="size-3.5" />
    </span>
    <span className="min-w-0">{label}</span>
  </button>
);

export const Suggestions = ({
  noKey,
  record,
  onPick,
  onWink,
}: {
  noKey: boolean;
  record: AssistantRecordType | null;
  onPick: (text: string) => void;
  onWink: (winking: boolean) => void;
}) => {
  const { t } = useTranslation('assistant');
  const suggestions = [...(record ? ABOUT_RECORD[record] : []), ...GENERAL].slice(0, 4);

  return (
    <div className="@container flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-4 pt-3 pb-6">
      {noKey ? (
        <div className="w-full max-w-3xl">
          <KeyNotice />
        </div>
      ) : (
        <ul
          className="grid w-full max-w-2xl grid-cols-1 gap-2 @md:grid-cols-2"
          aria-label={t('empty.suggestions', 'Suggestions')}
          onPointerOver={() => onWink(true)}
          onPointerLeave={() => onWink(false)}
        >
          {suggestions.map(([key, text, Glyph], index) => (
            <li
              key={key}
              className="animate-appear"
              style={{ '--appear-delay': `${index * 60}ms`, '--appear-y': '4px' }}
            >
              <StarterCard icon={Glyph} label={t(key, text)} onClick={() => onPick(t(key, text))} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
