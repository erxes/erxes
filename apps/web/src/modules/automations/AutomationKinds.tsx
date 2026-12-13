import type { Automation, AutomationDefinition } from '@erxes/core-contract';
import { IconBolt, IconPlus, IconSparkles, IconTemplate } from '@tabler/icons-react';
import { Button, cn, Empty, Tabs, Tooltip, useMediaQuery } from 'erxes-ui';
import { parseAsStringLiteral, useQueryState } from 'nuqs';
import { type ComponentProps, type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LOOK } from './builder/stepLook';
import { TemplatePicker } from './TemplatePicker';

type Kind = Automation['kind'];

const KINDS = ['flow', 'ai'] as const;

const useWideHeader = () => useMediaQuery('(min-width: 640px)');

export const HeaderAction = ({
  icon,
  label,
  ...props
}: ComponentProps<typeof Button> & { icon: ReactNode; label: string }) => {
  if (useWideHeader())
    return (
      <Button variant="outline" {...props}>
        {icon}
        {label}
      </Button>
    );

  return (
    <Tooltip>
      <Tooltip.Trigger
        render={<Button variant="outline" size="icon" aria-label={label} {...props} />}
      >
        {icon}
      </Tooltip.Trigger>
      <Tooltip.Content>{label}</Tooltip.Content>
    </Tooltip>
  );
};

const AI_STARTER: AutomationDefinition = {
  trigger: { kind: 'schedule', every: 'week', at: '09:00', weekdays: [1] },
  steps: [{ id: 'ai', type: 'ai', agentId: '', goal: '' }],
  reentry: 'always',
};

const FLOW_STARTER: AutomationDefinition = {
  trigger: { kind: 'event', event: 'core.customer.created' },
  steps: [
    {
      id: 'note',
      type: 'action',
      action: 'core.note.add',
      input: { body: 'Welcome {{subject.firstName}}!' },
    },
  ],
  reentry: 'always',
};

export const useKind = () =>
  useQueryState(
    'kind',
    parseAsStringLiteral(KINDS).withDefault('flow').withOptions({ history: 'replace' }),
  );

export const KindTabs = ({ kind, onKind }: { kind: Kind; onKind: (kind: Kind) => void }) => {
  const { t } = useTranslation('automations');

  const tabs = [
    {
      value: 'ai',
      label: t('ai-workflows', 'AI workflows'),
      Icon: IconSparkles,
      tone: LOOK.ai.tone,
    },
    { value: 'flow', label: t('flows', 'Flows'), Icon: IconBolt, tone: LOOK.action.tone },
  ] as const;

  return (
    <Tabs value={kind} onValueChange={(next) => onKind(next === 'ai' ? 'ai' : 'flow')}>
      <Tabs.List
        variant="segment"
        aria-label={t('kinds', 'Automation kinds')}
        className="grid w-full grid-cols-2 sm:w-fit"
      >
        {tabs.map(({ value, label, Icon, tone }) => (
          <Tabs.Trigger key={value} value={value}>
            <span
              aria-hidden
              className={cn('flex size-6 items-center justify-center rounded-md', tone)}
            >
              <Icon className="size-4" />
            </span>
            <span className="truncate">{label}</span>
          </Tabs.Trigger>
        ))}
      </Tabs.List>
    </Tabs>
  );
};

interface CreateProps {
  disabled: boolean;
  onCreate: (input: { name: string; definition: AutomationDefinition }) => void;
}

const CreateButton = ({
  label,
  name,
  definition,
  disabled,
  onCreate,
}: CreateProps & { label: string; name: string; definition: AutomationDefinition }) => {
  const { t } = useTranslation('automations');

  return (
    <Button disabled={disabled} onClick={() => onCreate({ name, definition })}>
      <IconPlus />
      {useWideHeader() ? label : t('new-short', 'New')}
    </Button>
  );
};

export const NewAiWorkflow = (props: CreateProps) => {
  const { t } = useTranslation('automations');

  return (
    <CreateButton
      {...props}
      label={t('new-ai', 'New AI workflow')}
      name={t('untitled-ai', 'Untitled AI workflow')}
      definition={AI_STARTER}
    />
  );
};

export const FlowActions = ({ disabled, onCreate }: CreateProps) => {
  const { t } = useTranslation('automations');
  const [picking, setPicking] = useState(false);

  return (
    <>
      <HeaderAction
        icon={<IconTemplate />}
        label={t('from-template', 'From a template')}
        disabled={disabled}
        onClick={() => setPicking(true)}
      />
      <CreateButton
        disabled={disabled}
        onCreate={onCreate}
        label={t('new', 'New automation')}
        name={t('untitled', 'Untitled automation')}
        definition={FLOW_STARTER}
      />
      <TemplatePicker
        open={picking}
        onOpenChange={setPicking}
        onPick={(picked) => {
          setPicking(false);
          onCreate(picked);
        }}
      />
    </>
  );
};

export const NoAutomations = ({ kind }: { kind: Kind }) => {
  const { t } = useTranslation('automations');

  return (
    <Empty>
      <Empty.Header>
        <Empty.Media variant="icon">{kind === 'ai' ? <IconSparkles /> : <IconBolt />}</Empty.Media>
        <Empty.Title>
          {kind === 'ai' ? t('ai-empty', 'No AI workflows yet') : t('empty', 'No automations yet')}
        </Empty.Title>
        <Empty.Description>
          {kind === 'ai'
            ? t('ai-empty-description', 'When something happens, an AI employee does the work.')
            : t(
                'empty-description',
                'When something happens — a customer is created, a plugin event fires — do the busywork for you.',
              )}
        </Empty.Description>
      </Empty.Header>
    </Empty>
  );
};
