import type { AppConnectStep } from '@erxes/core-contract/mcpServers';
import { IconAlertTriangle, IconExternalLink, IconLoader2, IconRefresh } from '@tabler/icons-react';
import { Alert, Button, Dialog } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { AppConnectSheet } from './AppConnectSheet';
import type { AppConnectFlow } from './useAppConnect';

/** Waits for the member to finish an app's sign-in, and opens it when the browser didn't. */
const AppSignIn = ({
  flow: { problem, connecting, open, stop },
  step: { app, url },
  onRestart,
}: {
  flow: AppConnectFlow;
  step: Extract<AppConnectStep, { kind: 'oauth' }>;
  onRestart: () => void;
}) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const { name } = app;

  return (
    <Dialog open disablePointerDismissal onOpenChange={(next) => !next && stop()}>
      <Dialog.Content>
        <Dialog.Header>
          <Dialog.Title>
            <span className="flex items-center gap-2">
              {!problem && <IconLoader2 aria-hidden className="size-4 animate-spin" />}
              {problem
                ? t('not-connected', '{{name}} is not connected', { name })
                : t('connecting', 'Connecting {{name}}…', { name })}
            </span>
          </Dialog.Title>
          <Dialog.Description>
            {problem ??
              t(
                'connecting-help',
                'Sign in to {{name}} in the new window. If it didn’t open, continue from here.',
                { name },
              )}
          </Dialog.Description>
        </Dialog.Header>
        <Dialog.Footer>
          <Button variant="outline" onClick={stop}>
            {t('cancel', 'Cancel')}
          </Button>
          {problem ? (
            <Button disabled={connecting !== null} onClick={onRestart}>
              <IconRefresh />
              {t('try-again', 'Try again')}
            </Button>
          ) : (
            <Button onClick={() => open(url)}>
              <IconExternalLink />
              {t('continue-to', 'Continue to {{name}}', { name })}
            </Button>
          )}
        </Dialog.Footer>
      </Dialog.Content>
    </Dialog>
  );
};

/** What connecting an app asks of the member right now, if anything. */
export const AppConnect = ({ flow }: { flow: AppConnectFlow }) => {
  if (!flow.current) return null;

  const { input, step } = flow.current;

  if (step.kind === 'oauth') {
    return <AppSignIn flow={flow} step={step} onRestart={() => flow.connect(input)} />;
  }

  return (
    <AppConnectSheet
      step={step}
      scope={input.scope}
      submitting={flow.connecting !== null}
      onSubmit={(formData) => flow.connect({ ...input, formData })}
      onClose={flow.stop}
    >
      {flow.problem && (
        <Alert variant="destructive">
          <IconAlertTriangle />
          <Alert.Description>{flow.problem}</Alert.Description>
        </Alert>
      )}
    </AppConnectSheet>
  );
};
