import type { McpServer } from '@erxes/core-contract/mcpServers';
import { IconAlertTriangle, IconCircleCheck, IconX } from '@tabler/icons-react';
import { Alert, Button } from 'erxes-ui';
import { parseAsString, useQueryStates } from 'nuqs';
import { useTranslation } from 'react-i18next';

/** What a custom MCP's sign-in brought, once it sends the member back to the page listing it. */
export const SignInReturned = ({ servers }: { servers: McpServer[] }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });

  const [params, setParams] = useQueryStates({
    connected: parseAsString,
    error: parseAsString,
  });

  const server = servers.find((candidate) => candidate.id === params.connected);

  if (!server && !params.error) return null;

  return (
    <div className="relative">
      {server ? (
        <Alert>
          <IconCircleCheck />
          <Alert.Title>
            {t('signed-in', '{{name}} is connected: {{count}} tools', {
              name: server.name,
              count: server.tools.length,
            })}
          </Alert.Title>
        </Alert>
      ) : (
        <Alert variant="destructive">
          <IconAlertTriangle />
          <Alert.Title>{t('sign-in-failed', 'Sign-in did not finish. Try again.')}</Alert.Title>
        </Alert>
      )}
      <Button
        variant="ghost"
        size="icon"
        className="absolute top-1.5 right-1.5"
        aria-label={t('dismiss', 'Dismiss')}
        onClick={() => void setParams({ connected: null, error: null })}
      >
        <IconX />
      </Button>
    </div>
  );
};
