import { useCan } from '~/modules/auth/session';

export const useMayOpenIntegrations = () => {
  const can = useCan();

  return (
    can('integrations.manage') ||
    can('payments.manage') ||
    can('assistant.manage') ||
    can('ebarimt.view')
  );
};
