import { useToast } from 'erxes-ui';
import { parseAsString, useQueryStates } from 'nuqs';
import { useEffect, useEffectEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useReturnTrip } from '~/modules/navigation/returnTrip';
import { useConnections } from './useVault';

const CANCELLED = new Set(['denied', 'access_denied']);

const OAUTH_CODE = /^[a-z_]+$/;

/**
 * Says how an app's sign-in ended when it comes back to Settings (`?connected` or `?error`,
 * set by the OAuth callback), then takes them out of the address.
 */
export const useSignInResult = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.oauth' });
  const { toast } = useToast();

  const [{ connected, error }, setParams] = useQueryStates({
    connected: parseAsString,
    error: parseAsString,
  });

  const returnTrip = useReturnTrip();
  const goBack = useEffectEvent(() => returnTrip());
  const connections = useConnections();
  const name = connections.data?.data.find((connection) => connection.id === connected)?.name;

  useEffect(() => {
    if (error) {
      toast({
        variant: 'destructive',
        title: CANCELLED.has(error)
          ? t('cancelled', 'Sign-in was cancelled')
          : OAUTH_CODE.test(error)
            ? t('failed', 'Sign-in didn’t finish. Try again.')
            : error,
      });
      void setParams({ connected: null, error: null });

      return;
    }

    if (!connected || !name) return;

    toast({ title: t('connected', '{{name}} is connected', { name }) });

    if (!goBack()) void setParams({ connected: null, error: null });
  }, [connected, error, name, setParams, t, toast]);
};
