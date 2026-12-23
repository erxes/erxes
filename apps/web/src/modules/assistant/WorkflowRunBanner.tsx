import type { AssistantAutomation } from '@erxes/core-contract';
import { IconBolt, IconChevronDown } from '@tabler/icons-react';
import { Button, Collapsible } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { CopyButton } from './CopyButton';

/** The start of a turn no one typed: the workflow that ran, with what it asked folded away. */
export const WorkflowRunBanner = ({
  automation,
  prompt,
}: {
  automation: AssistantAutomation;
  prompt: string;
}) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'workflow-run' });

  return (
    <Collapsible>
      <div className="w-full rounded-xl border border-border/60 bg-muted/25 px-3.5 py-2.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              aria-hidden
              className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary-text"
            >
              <IconBolt className="size-4" />
            </span>
            <p className="min-w-0 text-sm break-words">
              <Link
                to={paths.automations.automation(automation.id)}
                className="font-medium text-foreground hover:underline"
              >
                {automation.name}
              </Link>
              <span className="text-muted-foreground"> · {t('label', 'Workflow run')}</span>
            </p>
          </div>
          {prompt && (
            <Collapsible.Trigger
              render={<Button variant="ghost" size="sm" tone="muted" className="shrink-0" />}
            >
              {t('prompt', 'Prompt')}
              <IconChevronDown
                aria-hidden
                className="transition-transform in-data-panel-open:rotate-180 motion-reduce:transition-none"
              />
            </Collapsible.Trigger>
          )}
        </div>
        {prompt && (
          <Collapsible.Panel>
            <div className="mt-2.5 flex items-start gap-2 border-t border-border/50 pt-2.5">
              <p className="min-w-0 flex-1 text-xs leading-5 break-words whitespace-pre-wrap text-muted-foreground">
                {prompt}
              </p>
              <CopyButton text={prompt} />
            </div>
          </Collapsible.Panel>
        )}
      </div>
    </Collapsible>
  );
};
