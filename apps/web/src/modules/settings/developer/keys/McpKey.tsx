import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconPlus } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, useToast } from 'erxes-ui';
import { type SubmitEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FormSheet } from '~/components/FormSheet';
import { useCan } from '~/modules/auth/session';
import { AccessSection } from './KeyAccess';
import { fitLimits, keyRules, newDraft } from './keyDraft';
import { Expiry } from './KeyLimits';
import { useGiver, useKeyPlugins } from './useKeyPlugins';

const freeName = (base: string, taken: ReadonlySet<string>) =>
  Array.from({ length: taken.size + 1 }, (_, index) =>
    index ? `${base} ${index + 1}` : base,
  ).find((name) => !taken.has(name)) ?? base;

const KeySheet = ({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (key: string) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'mcp' });
  const { toast } = useToast();
  const client = useQueryClient();
  const giver = useGiver();
  const keys = useQuery(orpc.apiKeys.list.queryOptions());
  const [draft, setDraft] = useState(() => newDraft(giver));

  const create = useMutation(
    orpc.apiKeys.create.mutationOptions({
      onSuccess: ({ key }) => {
        void client.invalidateQueries({ queryKey: orpc.apiKeys.list.key() });
        onCreated(key);
        onClose();
      },
      onError: (failure) =>
        toast({
          variant: 'destructive',
          title: t('key-failed', 'Could not create the key'),
          description: messageOf(failure),
        }),
    }),
  );

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();

    const taken = new Set((keys.data?.data ?? []).map((key) => key.name));

    create.mutate({
      ...keyRules({ ...draft, name: freeName(t('key-name', 'MCP server'), taken) }),
      lifetimeDays: draft.lifetime === 'keep' ? null : draft.lifetime,
    });
  };

  return (
    <FormSheet
      open
      onOpenChange={(next) => !next && onClose()}
      title={t('key-new', 'New key for MCP')}
      onSubmit={submit}
      submitLabel={t('key-create', 'Create key')}
      submitting={create.isPending || keys.isPending}
      size="2xl"
    >
      <AccessSection collapsible draft={draft} onChange={(next) => setDraft(fitLimits(next))} />
      <div className="rounded-lg border bg-background p-5">
        <Expiry draft={draft} onChange={setDraft} />
      </div>
      {keys.isError && (
        <p role="alert" className="text-sm text-destructive-text">
          {messageOf(keys.error)}
        </p>
      )}
    </FormSheet>
  );
};

export const McpKey = ({ onCreated }: { onCreated: (key: string) => void }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'mcp' });
  const can = useCan();
  const { loading } = useKeyPlugins();
  const [open, setOpen] = useState(false);

  if (!can('api_keys.create')) return null;

  return (
    <>
      <Button variant="outline" size="sm" disabled={loading} onClick={() => setOpen(true)}>
        <IconPlus />
        {t('key-create', 'Create key')}
      </Button>
      {open && <KeySheet onClose={() => setOpen(false)} onCreated={onCreated} />}
    </>
  );
};
