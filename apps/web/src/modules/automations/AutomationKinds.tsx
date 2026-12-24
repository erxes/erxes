import type { AutomationDefinition } from '@erxes/core-contract';
import { IconBolt, IconPlus, IconTemplate } from '@tabler/icons-react';
import { Button, Empty, Tooltip, useMediaQuery } from 'erxes-ui';
import { type ComponentProps, type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TemplatePicker } from './TemplatePicker';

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

interface CreateProps {
  disabled: boolean;
  onCreate: (input: { name: string; definition: AutomationDefinition }) => void;
}

export const FlowActions = ({ disabled, onCreate }: CreateProps) => {
  const { t } = useTranslation('automations');
  const [picking, setPicking] = useState(false);
  const wide = useWideHeader();

  return (
    <>
      <HeaderAction
        icon={<IconTemplate />}
        label={t('from-template', 'From a template')}
        disabled={disabled}
        onClick={() => setPicking(true)}
      />
      <Button
        disabled={disabled}
        onClick={() =>
          onCreate({ name: t('untitled', 'Untitled automation'), definition: FLOW_STARTER })
        }
      >
        <IconPlus />
        {wide ? t('new', 'New automation') : t('new-short', 'New')}
      </Button>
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

export const NoAutomations = () => {
  const { t } = useTranslation('automations');

  return (
    <Empty>
      <Empty.Header>
        <Empty.Media variant="icon">
          <IconBolt />
        </Empty.Media>
        <Empty.Title>{t('empty', 'No automations yet')}</Empty.Title>
        <Empty.Description>
          {t(
            'empty-description',
            'When something happens — a customer is created, a plugin event fires — do the busywork for you.',
          )}
        </Empty.Description>
      </Empty.Header>
    </Empty>
  );
};
