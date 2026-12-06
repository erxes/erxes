import type { IntegrationConnection, IntegrationScope } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { useMutation } from '@tanstack/react-query';
import { useId, useState } from 'react';
import type { Integration } from '../integrations/catalog';
import {
  ConnectionFieldInputs,
  connectionKeys,
  type ConnectionValues,
  useConnectionsChanged,
} from '../integrations/ConnectionFields';
import { ConnectionNameInput, useConnectionName } from './ConnectionName';
import { ConnectionScopePicker, useConnectionScope } from './ConnectionScope';
import { useConnections } from './useVault';

export const useKeysForm = (
  integration: Integration,
  {
    scope: wanted,
    onConnected,
    onError,
  }: {
    scope?: IntegrationScope;
    onConnected: (connection: IntegrationConnection) => void;
    onError: (error: Error) => void;
  },
) => {
  const changed = useConnectionsChanged();
  const lookup = useConnections();
  const { open, scope, setScope } = useConnectionScope(integration, wanted);
  const { name, setName, taken, ready: named } = useConnectionName(integration);
  const [values, setValues] = useState<ConnectionValues>({});
  const { keys, ready } = connectionKeys(integration, values);

  const connect = useMutation(
    orpc.integrations.connect.mutationOptions({
      onSuccess: (connection) => {
        setValues({});
        void changed();
        onConnected(connection);
      },
      onError,
    }),
  );

  return {
    integration,
    open,
    scope,
    setScope,
    name,
    setName,
    taken,
    values,
    setValue: (key: string, value: string | boolean) =>
      setValues((current) => ({ ...current, [key]: value })),
    lookup,
    complete: ready && named && lookup.isSuccess,
    saving: connect.isPending,
    error: connect.error,
    submit: () => connect.mutate({ key: integration.key, name: name.trim(), scope, keys }),
  };
};

export type KeysForm = ReturnType<typeof useKeysForm>;

export const KeysFields = ({ form, keysOnly = false }: { form: KeysForm; keysOnly?: boolean }) => {
  const id = useId();

  return (
    <>
      {!keysOnly && (
        <>
          <ConnectionScopePicker open={form.open} scope={form.scope} onChange={form.setScope} />
          <ConnectionNameInput
            id={`${id}-name`}
            integration={form.integration}
            name={form.name}
            taken={form.taken}
            onChange={form.setName}
          />
        </>
      )}
      <ConnectionFieldInputs
        integration={form.integration}
        values={form.values}
        onChange={form.setValue}
      />
    </>
  );
};
