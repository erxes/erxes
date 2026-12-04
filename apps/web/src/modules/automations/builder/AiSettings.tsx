import { orpc } from '@erxes/core-contract/client';
import { IconSparkles } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Select } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { Field } from './Field';
import type { SettingsProps } from './stepSettingsProps';
import { TemplateInput } from './TemplateInput';
import { useStepData } from './useStepData';

const aiEmployeesQuery = () =>
  orpc.users.list.queryOptions({ input: { kind: 'agent', status: 'active', limit: 100 } });

const AiEmployeeSelect = ({
  value,
  disabled,
  onChange,
}: {
  value: string;
  disabled?: boolean;
  onChange: (agentId: string) => void;
}) => {
  const { t } = useTranslation('automations');
  const employees = useQuery(aiEmployeesQuery());
  const list = employees.data?.data ?? [];

  if (employees.isSuccess && !list.length)
    return (
      <Link
        to={paths.settings.agents}
        className="flex items-center gap-2 rounded-md border border-dashed px-3 py-2 text-sm text-primary-text hover:bg-accent/50"
      >
        <IconSparkles className="size-4" />
        {t('add-ai-employee', 'Add an AI employee')}
      </Link>
    );

  return (
    <Select value={value} disabled={disabled} onValueChange={onChange}>
      <Select.Trigger aria-label={t('ai-employee', 'AI employee')}>
        <Select.Value placeholder={t('choose-ai-employee', 'Choose an AI employee')} />
      </Select.Trigger>
      <Select.Content>
        {list.map((employee) => (
          <Select.Item key={employee.id} value={employee.id}>
            {employee.fullName ?? employee.id}
          </Select.Item>
        ))}
      </Select.Content>
    </Select>
  );
};

export const AiSettings = ({ step, subject, disabled, onChange }: SettingsProps<'ai'>) => {
  const { t } = useTranslation('automations');
  const dataFields = useStepData(step.id, subject);

  return (
    <>
      <Field label={t('ai-employee', 'AI employee')} required invalid={!step.agentId}>
        <AiEmployeeSelect
          value={step.agentId}
          disabled={disabled}
          onChange={(agentId) => onChange({ ...step, agentId })}
        />
      </Field>
      <Field label={t('ai-goal', 'Goal')} required invalid={!step.goal.trim()}>
        <TemplateInput
          label={t('ai-goal', 'Goal')}
          value={step.goal}
          onChange={(goal) => onChange({ ...step, goal })}
          fields={dataFields}
          subject={subject}
          multiline
          placeholder={t(
            'ai-goal-placeholder',
            "Summarise last week's new deals and email me the top 5",
          )}
          invalid={!step.goal.trim()}
          disabled={disabled}
        />
      </Field>
    </>
  );
};
