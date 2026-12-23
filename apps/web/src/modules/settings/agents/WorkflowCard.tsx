import type { Automation } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import {
  IconDots,
  IconExternalLink,
  IconPencil,
  IconPlayerPlay,
  IconTrash,
} from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Badge,
  Button,
  cn,
  DropdownMenu,
  IconTip,
  Switch,
  useConfirm,
  useFormat,
  useToast,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { inZone } from '~/lib/timeZones';
import { aiStepOf } from '~/modules/automations/aiWorkflows';
import type { describeTrigger } from '~/modules/automations/builder/flowText';
import { TriggerIcon } from '~/modules/automations/TemplatePicker';
import { useAutomationToggle } from '~/modules/automations/useAutomationToggle';

const STATUSES = {
  active: { variant: 'success', label: 'Active' },
  paused: { variant: 'warning', label: 'Paused' },
  draft: { variant: 'secondary', label: 'Draft' },
} as const;

const useWorkflowsText = () => useTranslation('settings', { keyPrefix: 'agents.workflows' }).t;

/** Starts it once now, whatever its trigger. */
const RunNow = ({ workflow }: { workflow: Automation }) => {
  const t = useWorkflowsText();
  const { toast } = useToast();
  const client = useQueryClient();
  const label = t('run-now', 'Run now');

  const start = useMutation(
    orpc.automations.start.mutationOptions({
      onSuccess: ({ started }) =>
        toast({
          title:
            started > 0
              ? t('started', '{{name}} is running', { name: workflow.name })
              : t('started-none', 'No matching records to run on'),
        }),
      onError: (error) =>
        toast({
          variant: 'destructive',
          title: t('start-failed', 'Could not start it'),
          description: messageOf(error),
        }),
      onSettled: () => client.invalidateQueries({ queryKey: orpc.automations.key() }),
    }),
  );

  return (
    <IconTip label={label}>
      <Button
        variant="ghost"
        size="icon"
        aria-label={label}
        // Core starts only a workflow that is on.
        disabled={start.isPending || workflow.status !== 'active'}
        onClick={() => start.mutate({ id: workflow.id })}
      >
        <IconPlayerPlay />
      </Button>
    </IconTip>
  );
};

const MoreMenu = ({ workflow }: { workflow: Automation }) => {
  const t = useWorkflowsText();
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const client = useQueryClient();

  const remove = useMutation(
    orpc.automations.remove.mutationOptions({
      onSuccess: () => client.invalidateQueries({ queryKey: orpc.automations.key() }),
      onError: (error) =>
        toast({
          variant: 'destructive',
          title: t('delete-failed', 'Could not delete it'),
          description: messageOf(error),
        }),
    }),
  );

  const askRemove = () =>
    void confirm({
      message: t('delete-confirm', 'Delete “{{name}}”? Runs in progress stop.', {
        name: workflow.name,
      }),
      options: { okLabel: t('delete', 'Delete'), variants: { ok: 'destructive' } },
    }).then(() => remove.mutate({ id: workflow.id }));

  return (
    <DropdownMenu>
      <DropdownMenu.Trigger
        aria-label={t('more', 'More')}
        render={<Button variant="ghost" size="icon" />}
      >
        <IconDots />
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end" className="w-56">
        <DropdownMenu.LinkItem render={<Link to={paths.automations.automation(workflow.id)} />}>
          <IconExternalLink />
          {t('open-editor', 'Open full editor & runs')}
        </DropdownMenu.LinkItem>
        <DropdownMenu.Separator />
        <DropdownMenu.Item variant="destructive" disabled={remove.isPending} onClick={askRemove}>
          <IconTrash />
          {t('delete', 'Delete')}
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};

const Controls = ({ workflow, onEdit }: { workflow: Automation; onEdit: () => void }) => {
  const t = useWorkflowsText();
  const toggle = useAutomationToggle();
  const active = workflow.status === 'active';
  const edit = t('edit', 'Edit');

  return (
    <div className="ml-auto flex items-center gap-1">
      <RunNow workflow={workflow} />
      <IconTip label={edit}>
        <Button variant="ghost" size="icon" aria-label={edit} onClick={onEdit}>
          <IconPencil />
        </Button>
      </IconTip>
      <MoreMenu workflow={workflow} />
      <Switch
        className="ml-2"
        checked={active}
        disabled={toggle.isPending}
        aria-label={active ? t('pause', 'Pause') : t('turn-on', 'Turn on')}
        onCheckedChange={() => toggle.mutate(workflow)}
      />
    </div>
  );
};

/** When it runs next, on the organisation's clock as its schedule is, and how its runs went. */
const Runs = ({ workflow, timezone }: { workflow: Automation; timezone: string }) => {
  const t = useWorkflowsText();
  const { dateTime } = useFormat();
  const { succeeded, failed, running } = workflow.stats;
  const next = workflow.status === 'active' ? workflow.nextRunAt : null;

  return (
    <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground tabular-nums empty:hidden">
      {next && (
        <span>{t('next', 'Next: {{when}}', { when: dateTime(inZone(next, timezone)) })}</span>
      )}
      {running > 0 && (
        <span className="text-primary-text">
          {t('running', '{{count}} running', { count: running })}
        </span>
      )}
      {succeeded > 0 && <span>{t('done', '{{count}} done', { count: succeeded })}</span>}
      {failed > 0 && (
        <span className="text-destructive-text">
          {t('failed', '{{count}} failed', { count: failed })}
        </span>
      )}
    </p>
  );
};

/** One of an AI employee's workflows: when it runs, what it does, how it went and its controls. */
export const WorkflowCard = ({
  workflow,
  when,
  timezone,
  onEdit,
}: {
  workflow: Automation;
  /** What starts it, and the zone or condition that narrows it. */
  when: ReturnType<typeof describeTrigger>;
  /** The organisation's, which schedules follow. */
  timezone: string;
  /** Undefined for a member who may only see workflows. */
  onEdit: (() => void) | undefined;
}) => {
  const t = useWorkflowsText();
  const { variant, label } = STATUSES[workflow.status];
  const goal = aiStepOf(workflow)?.goal.trim();
  const { kind } = workflow.definition.trigger;

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border bg-background p-4 shadow-xs">
      <span
        className={cn(
          'flex size-10 shrink-0 items-center justify-center rounded-lg',
          workflow.status === 'active'
            ? 'bg-success/10 text-(--success-text)'
            : 'bg-muted text-muted-foreground',
        )}
      >
        {kind === 'manual' ? (
          <IconPlayerPlay className="size-5" />
        ) : (
          <TriggerIcon kind={kind} className="size-5" />
        )}
      </span>
      <div className="flex min-w-0 flex-1 basis-52 flex-col gap-0.5">
        <div className="flex min-w-0 items-center gap-2">
          <Link
            to={paths.automations.automation(workflow.id)}
            className="truncate text-sm font-semibold hover:underline"
          >
            {workflow.name}
          </Link>
          <Badge variant={variant} className="shrink-0">
            {t(`status.${workflow.status}`, label)}
          </Badge>
        </div>
        <p className="truncate text-sm">
          {when.title}
          {when.detail && <span className="text-muted-foreground"> · {when.detail}</span>}
        </p>
        <p className="truncate text-sm text-muted-foreground">
          {goal || t('uses-brief', "Uses employee's job brief")}
        </p>
        <Runs workflow={workflow} timezone={timezone} />
      </div>
      {onEdit && <Controls workflow={workflow} onEdit={onEdit} />}
    </li>
  );
};
