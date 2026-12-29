import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconLogin2, IconPlugConnected } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Spinner, useToast } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { paths } from '~/lib/paths';
import type { Integration } from '~/modules/settings/integrations/catalog';
import {
  IntegrationMark,
  useIntegrationText,
} from '~/modules/settings/integrations/IntegrationStatusBadge';
import { connectsThroughApp } from '~/modules/settings/vault/GithubAppPicker';
import { KeysFields, useKeysForm } from '~/modules/settings/vault/KeysForm';
import { useKeyedIntegrations } from '~/modules/settings/vault/useVault';
import {
  ConnectCard,
  ConnectedRow,
  type ConnectProps,
  Problem,
  useRememberSignIn,
  useReturnTo,
} from './connectCard';

type FormProps = ConnectProps & { integration: Integration; brand: string };

const useFailed = () => {
  const { toast } = useToast();

  return (error: unknown) => toast({ variant: 'destructive', title: messageOf(error) });
};

const SignIn = ({ card, integration, brand }: FormProps) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'ui.connect' });
  const returnTo = useReturnTo();
  const rememberSignIn = useRememberSignIn();
  const onError = useFailed();

  const authorize = useMutation(
    orpc.integrations.authorize.mutationOptions({
      onSuccess: ({ url }) => window.location.assign(url),
      onError,
    }),
  );

  return (
    <>
      {!integration.oauth?.client && (
        <Link
          to={paths.settings.integration(integration.key)}
          className="text-xs text-primary-text underline"
        >
          {t('set-up-app', 'Set up the app first')}
        </Link>
      )}
      <button
        type="button"
        className="a2-btn a2-btn-primary a2-btn-sm self-end"
        disabled={!integration.oauth?.client || authorize.isPending}
        onClick={() => {
          rememberSignIn(card);
          authorize.mutate({ key: integration.key, returnTo });
        }}
      >
        <IconLogin2 aria-hidden className="size-3.5" />
        {t('sign-in-with', 'Sign in with {{name}}', { name: brand })}
      </button>
    </>
  );
};

const KeysForm = ({ integration, brand, onDone }: FormProps) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'ui.connect' });
  const [done, setDone] = useState(false);

  const form = useKeysForm(integration, {
    onConnected: (connection) => {
      setDone(true);
      onDone({ kind: 'integration', id: connection.id, name: connection.name });
    },
    onError: useFailed(),
  });

  if (done) return <ConnectedRow />;

  if (connectsThroughApp(integration.key)) {
    return (
      <Link
        to={paths.settings.integration(integration.key)}
        className="a2-btn a2-btn-primary a2-btn-sm self-end"
      >
        <IconPlugConnected aria-hidden className="size-3.5" />
        {t('github-org', 'Connect in Settings')}
      </Link>
    );
  }

  return (
    <form
      className="a2-connect-form flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        form.submit();
      }}
    >
      <KeysFields form={form} />
      <button
        type="submit"
        className="a2-btn a2-btn-primary a2-btn-sm self-end"
        disabled={!form.complete || form.saving}
      >
        <IconPlugConnected aria-hidden className="size-3.5" />
        {t('connect-named', 'Connect {{name}}', { name: brand })}
      </button>
    </form>
  );
};

const IntegrationCard = (props: ConnectProps & { integration: Integration }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'ui.connect' });
  const { integration, live, returned } = props;
  const brand = useIntegrationText()(integration).name;
  const [again, setAgain] = useState(false);
  const mark = <IntegrationMark integration={integration} />;
  const title = props.label ?? brand;
  const connected = integration.status.state === 'connected';

  if (returned.done || (connected && !again)) {
    return (
      <ConnectCard title={title} mark={mark}>
        <ConnectedRow onAgain={live && !returned.done ? () => setAgain(true) : undefined} />
      </ConnectCard>
    );
  }

  const Form = integration.oauth ? SignIn : KeysForm;

  return (
    <ConnectCard title={title} mark={mark}>
      <Problem text={returned.error} onRetry={returned.retry} />
      {live ? (
        <Form {...props} brand={brand} />
      ) : (
        <p className="text-xs text-muted-foreground">{t('not-connected', 'Not connected')}</p>
      )}
    </ConnectCard>
  );
};

export const ConnectIntegration = (props: ConnectProps) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'ui.connect' });
  const { integrations, listed } = useKeyedIntegrations({ integration: props.target });
  const title = props.label ?? props.target ?? t('app', 'App');

  const integration = props.target
    ? integrations.find((item) => item.key === props.target)
    : undefined;

  if (listed.isError) {
    return (
      <ConnectCard title={title}>
        <Problem text={messageOf(listed.error)} onRetry={() => void listed.refetch()} />
      </ConnectCard>
    );
  }

  if (listed.isPending) return <Spinner />;

  if (!integration) {
    return (
      <ConnectCard title={title}>
        <Problem text={t('unknown', 'Not available here')} />
      </ConnectCard>
    );
  }

  return <IntegrationCard key={integration.key} {...props} integration={integration} />;
};
