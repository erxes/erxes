import type { ApiKey, ApiKeyType } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconApps, IconKey, IconRobot } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  PageContainer,
  PageHeader,
  ScrollArea,
  Spinner,
  Tabs,
  useToast,
  AppBreadcrumb,
} from 'erxes-ui';
import { useQueryState } from 'nuqs';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { QueryState } from '~/components/QueryState';
import { ShownOnce } from '~/components/ShownOnce';
import { paths } from '~/lib/paths';
import { AppConnection, AppSecret, RedirectSection } from './AppConnection';
import { KeyForm } from './KeyForm';
import { type KeyDraft, draftOf, keyRules, newDraft } from './keyDraft';
import { KeySummary } from './KeySummary';
import { TryKey } from './TryKey';
import { useGiver, useKeyPlugins } from './useKeyPlugins';

const useSaveKey = (
  saved: ApiKey | undefined,
  { plugin, type }: { plugin: string | undefined; type: ApiKeyType },
  onCreated: (key: string, id: string) => void,
) => {
  const { t } = useTranslation('settings', { keyPrefix: 'api-keys.form' });
  const { toast } = useToast();
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: orpc.apiKeys.list.key() });

  const failed = (failure: Error) =>
    toast({
      variant: 'destructive',
      title: t('failed', 'Could not save the key'),
      description: messageOf(failure),
    });

  const create = useMutation(
    orpc.apiKeys.create.mutationOptions({
      onSuccess: ({ key, apiKey }) => {
        void refresh();
        onCreated(key, apiKey.id);
      },
      onError: failed,
    }),
  );

  const update = useMutation(
    orpc.apiKeys.update.mutationOptions({
      onSuccess: () => {
        void refresh();
        toast({ title: t('saved', 'Saved') });
      },
      onError: failed,
    }),
  );

  const save = (draft: KeyDraft) => {
    const rules = keyRules(draft);

    if (saved) {
      const sameRedirects = saved.redirectUris.join('\n') === draft.redirectUris.join('\n');

      update.mutate({
        id: saved.id,
        ...rules,
        redirectUris: sameRedirects ? undefined : draft.redirectUris,
        ...(draft.lifetime === 'keep' ? {} : { lifetimeDays: draft.lifetime }),
      });
    } else {
      create.mutate({
        ...rules,
        lifetimeDays: draft.lifetime === 'keep' ? null : draft.lifetime,
        plugin,
        type,
      });
    }
  };

  return { save, busy: create.isPending || update.isPending };
};

const NewSecret = ({
  shown,
  type,
  onClose,
}: {
  shown: { key: string; id: string };
  type: ApiKeyType;
  onClose: () => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'api-keys.form' });

  return type === 'oauth' ? (
    <AppSecret id={shown.id} secret={shown.key} onClose={onClose} />
  ) : (
    <ShownOnce
      value={shown.key}
      title={t('key-title', 'Your API key')}
      description={t(
        'key-description',
        'Copy it now: it won\'t be shown again. Send it with each call as "Authorization: Bearer <key>".',
      )}
      onClose={onClose}
    />
  );
};

const KeyEditor = ({
  saved,
  plugin,
  type,
}: {
  saved?: ApiKey;
  plugin?: string;
  type: ApiKeyType;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'api-keys.form' });
  const giver = useGiver();
  const navigate = useNavigate();

  const [draft, setDraft] = useState<KeyDraft>(() =>
    saved
      ? draftOf(saved, giver)
      : type === 'oauth'
        ? { ...newDraft(giver), lifetime: null }
        : newDraft(giver),
  );

  const [shown, setShown] = useState<{ key: string; id: string } | null>(null);
  const { save, busy } = useSaveKey(saved, { plugin, type }, (key, id) => setShown({ key, id }));

  const form = (
    <div className="grid items-start gap-6 lg:grid-cols-3">
      <div className="min-w-0 space-y-4 lg:col-span-2">
        {saved?.type === 'oauth' && (
          <>
            <AppConnection app={saved} />
            <RedirectSection draft={draft} onChange={setDraft} />
          </>
        )}
        <KeyForm draft={draft} onChange={setDraft} saved={saved?.expiresAt} type={type} />
      </div>
      <KeySummary draft={draft} saved={saved} busy={busy} onSave={() => save(draft)} type={type} />
    </div>
  );

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-6">
      {saved?.kind === 'member' && (
        <Alert>
          <Alert.Title>{t('old-title', 'This key was made before rules')}</Alert.Title>
          <Alert.Description>
            {t(
              'old-text',
              'It can do everything {{name}} can. Choose what it may do and save to limit it.',
              {
                name: saved.memberName ?? saved.memberEmail,
              },
            )}
          </Alert.Description>
        </Alert>
      )}
      {saved && type === 'api' ? (
        <Tabs defaultValue="access">
          <Tabs.List variant="underline" className="mb-4">
            <Tabs.Trigger value="access">{t('tab-access', 'Access')}</Tabs.Trigger>
            <Tabs.Trigger value="try">{t('tab-try', 'Try this key')}</Tabs.Trigger>
          </Tabs.List>
          <Tabs.Content value="access">{form}</Tabs.Content>
          <Tabs.Content value="try">
            <TryKey apiKey={saved} />
          </Tabs.Content>
        </Tabs>
      ) : (
        form
      )}
      {shown && (
        <NewSecret
          shown={shown}
          type={type}
          onClose={() => {
            void navigate(paths.settings.apiKeyOf(shown.id));
            setShown(null);
          }}
        />
      )}
    </div>
  );
};

/** Settings › API keys › New key, or one key: what it may do, and "Try this key". */
export const KeyEditorPage = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'api-keys' });
  const { id } = useParams();
  const keys = useQuery({ ...orpc.apiKeys.list.queryOptions(), enabled: Boolean(id) });
  const saved = keys.data?.data.find((key) => key.id === id);
  const { loading: pluginsLoading, titleOf } = useKeyPlugins();
  const [newFor] = useQueryState('plugin');
  const [newType] = useQueryState('type');
  const plugin = id ? saved?.plugin : newFor;
  const type: ApiKeyType = id ? (saved?.type ?? 'api') : newType === 'oauth' ? 'oauth' : 'api';
  const newPath = plugin ? paths.settings.apiKeyNewFor(plugin) : paths.settings.apiKeyNew;

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[
              { label: t('title', 'API keys'), to: paths.settings.apiKeys, icon: IconKey },
              ...(type === 'oauth'
                ? [
                    {
                      label: t('tab-apps', 'OAuth apps'),
                      to: paths.settings.oauthApps,
                      icon: IconApps,
                    },
                  ]
                : []),
              ...(plugin
                ? [
                    {
                      label: t('plugin-crumb', '{{plugin}} AI employees', {
                        plugin: titleOf(plugin),
                      }),
                      to: paths.settings.pluginKeys,
                      icon: IconRobot,
                    },
                  ]
                : []),
              id
                ? { label: saved?.name ?? '…', to: paths.settings.apiKeyOf(id) }
                : type === 'oauth'
                  ? { label: t('app.new', 'New app'), to: paths.settings.oauthAppNew }
                  : { label: t('form.new', 'New key'), to: newPath },
            ]}
          />
        </PageHeader.Start>
      </PageHeader>
      <ScrollArea className="flex-1">
        {pluginsLoading ? (
          <Spinner className="mx-auto my-12" />
        ) : id ? (
          <QueryState query={keys} className="py-12">
            {() =>
              saved ? (
                <KeyEditor key={saved.id} saved={saved} type={type} />
              ) : (
                <p className="p-6">{t('form.missing', 'This key is gone.')}</p>
              )
            }
          </QueryState>
        ) : (
          <KeyEditor key={plugin ?? type} plugin={plugin ?? undefined} type={type} />
        )}
      </ScrollArea>
    </PageContainer>
  );
};
