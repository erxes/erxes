import { Suspense } from 'react';
import { i18n } from '~/i18n';
import { lazyNamed } from '~/lib/lazyNamed';
import { useTeamAgent } from './useTeamAgent';

// A chat opens on any page; the picker's words are among the settings'.
const EmployeeModelPicker = lazyNamed(async () => {
  const [picker] = await Promise.all([
    import('./EmployeeModelPicker'),
    i18n.loadNamespaces('settings'),
  ]);

  return picker;
}, 'EmployeeModelPicker');

/** In the message box to an AI employee: its model, for a member who manages AI employees. */
export const EmployeeModel = ({
  userId,
  disabled = false,
}: {
  userId: string;
  disabled?: boolean;
}) => {
  const agent = useTeamAgent(userId);

  return (
    agent && (
      <Suspense fallback={null}>
        <EmployeeModelPicker agentId={agent.id} disabled={disabled} />
      </Suspense>
    )
  );
};
