import { useTranslation } from 'react-i18next';
import { type EmployeeState, useEmployeeState } from '~/modules/assistant/works/useEmployeeState';
import { useRoster } from '~/modules/settings/agents/useRoster';
import { HOME_NS } from './i18n';

/** The AI employees of the team, each with its face, its page and what it does now. */
export const useEmployees = () => {
  const { query, employees } = useRoster();
  const stateOf = useEmployeeState();

  return {
    // Not `isPending`: a member who may read neither list waits for nothing.
    loading: query.isLoading,
    failed: query.isError,
    employees: employees.map((employee) => ({ ...employee, ...stateOf(employee.id) })),
  };
};

export type Employee = ReturnType<typeof useEmployees>['employees'][number];

const TONES = { needs: 'text-warning-text', working: 'text-primary-text' } as const;

/** What an AI employee does now, in a word or two, and the color that says how pressing it is. */
export const useStateCaption = () => {
  const { t } = useTranslation(HOME_NS);

  return ({ dot, routines }: Pick<EmployeeState, 'dot' | 'routines'>) => {
    if (dot === 'needs' || dot === 'working') return { text: t(`rail.${dot}`), tone: TONES[dot] };

    return {
      text: routines > 0 ? t('rail.routines', { count: routines }) : t('rail.ready'),
      tone: 'text-muted-foreground',
    };
  };
};
