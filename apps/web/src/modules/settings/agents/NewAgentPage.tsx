import type { AgentSettings } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconArrowLeft, IconRobot } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AppBreadcrumb,
  Button,
  PageContainer,
  PageHeader,
  ScrollArea,
  Spinner,
  useToast,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { parseAsStringLiteral, useQueryState } from 'nuqs';
import { useNavigate } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { AccessSection } from '../developer/keys/KeyAccess';
import {
  fitLimits,
  type Giver,
  type KeyDraft,
  keyRules,
  newDraft,
  presetAccess,
} from '../developer/keys/keyDraft';
import { type KeyPlugin, useGiver, useKeyPlugins } from '../developer/keys/useKeyPlugins';
import { AGENT_MODES, type AgentMode, ModeSwitch } from './AgentFields';
import { NewAgentFields } from './NewAgentFields';
import { type Template, TEMPLATES, templateAccess } from './agentTemplates';
import { withContacts } from './teamAccess';
import type { TeamStarter } from './teamStarters';

const BLANK = TEMPLATES.find((template) => template.id === null) ?? null;

const TemplateCard = ({
  template,
  plugin,
  onPick,
}: {
  template: Template;
  plugin: KeyPlugin | undefined;
  onPick: () => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const missing = template.plugin !== null && !plugin?.usable;
  const Icon = template.icon;

  return (
    <button
      type="button"
      disabled={missing}
      onClick={onPick}
      className="flex flex-col items-start gap-2 rounded-lg border bg-background p-4 text-left hover:bg-accent disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-background"
    >
      <Icon aria-hidden className="size-6" />
      <span className="font-medium">{t(`template.${template.id ?? 'blank'}`, template.title)}</span>
      <span className="text-sm text-muted-foreground">
        {t(`template.${template.id ?? 'blank'}-description`, template.description)}
      </span>
      {missing && (
        <span className="text-xs text-muted-foreground">
          {t('needs-plugin', 'Needs {{plugin}}', {
            plugin: plugin?.title ?? template.pluginTitle,
          })}
        </span>
      )}
    </button>
  );
};

const initialAccess = (
  team: boolean,
  template: Template,
  plugin: KeyPlugin | undefined,
  giver: Giver,
) =>
  team
    ? withContacts(fitLimits(newDraft(giver)), giver)
    : fitLimits({
        ...newDraft(giver),
        preset: 'custom',
        ...templateAccess(template, plugin),
      });

const useCreateAgent = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const { toast } = useToast();
  const navigate = useNavigate();
  const client = useQueryClient();

  return useMutation(
    orpc.agents.create.mutationOptions({
      onSuccess: (agent) => {
        void client.invalidateQueries({ queryKey: orpc.agents.list.key() });
        void client.invalidateQueries({ queryKey: orpc.users.key() });
        void navigate(paths.settings.agentOf(agent.id));
      },
      onError: (failure) =>
        toast({
          variant: 'destructive',
          title: t('create-failed', 'Could not make it'),
          description: messageOf(failure),
        }),
    }),
  );
};

const AgentForm = ({
  mode,
  template,
  plugin,
  portalId,
}: {
  mode: AgentMode;
  template: Template;
  plugin: KeyPlugin | undefined;
  portalId: string | null;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const giver = useGiver();
  const team = mode === 'team';
  const create = useCreateAgent();

  const [draft, setDraft] = useState<AgentSettings>({
    name: template.name,
    instructions: template.instructions,
    provider: null,
    model: null,
    portalId: team ? null : portalId,
    web: false,
    memory: true,
    inTeam: team,
    monthlyTokenLimit: null,
  });

  const [access, setAccess] = useState<KeyDraft>(() =>
    initialAccess(team, template, plugin, giver),
  );

  const applyStarter = (starter: TeamStarter) => {
    setDraft((was) => ({ ...was, name: starter.name, instructions: starter.instructions }));
    setAccess((was) =>
      withContacts(
        fitLimits({
          ...was,
          preset: starter.preset,
          ...presetAccess(was.kind, starter.preset, giver),
        }),
        giver,
      ),
    );
  };

  const { areas, pluginAccess, actions, integrations, mcpServers } = keyRules(access);
  const ready = draft.name.trim() && draft.instructions.trim();

  return (
    <div className="space-y-4">
      <NewAgentFields
        draft={draft}
        needsPortal={template.customers}
        onChange={setDraft}
        onStarter={team ? applyStarter : undefined}
      />
      <AccessSection
        agent
        collapsible
        draft={access}
        onChange={(next) => setAccess(fitLimits(next))}
      />
      <div className="flex justify-end">
        <Button
          disabled={create.isPending || !ready}
          onClick={() =>
            create.mutate({
              ...draft,
              template: template.id,
              access: { areas, pluginAccess, actions, integrations, mcpServers },
            })
          }
        >
          {create.isPending && <Spinner size="sm" />}
          {team
            ? t('create-team', 'Make AI employee')
            : t('create-customers', 'Make customer agent')}
        </Button>
      </div>
    </div>
  );
};

/** Settings › AI employees › New: an AI employee, or a customer agent from a template. */
export const NewAgentPage = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const { plugins, loading } = useKeyPlugins();

  const [mode, setMode] = useQueryState(
    'mode',
    parseAsStringLiteral(AGENT_MODES).withDefault('team'),
  );

  const [picked, setPicked] = useState<Template | null>(null);
  const portals = useQuery(orpc.portals.list.queryOptions());
  const pluginOf = (template: Template) => plugins.find(({ name }) => name === template.plugin);

  const portalOf = (template: Template) =>
    template.customers
      ? (portals.data?.data.find(
          (portal) => template.plugin && portal.plugins.includes(template.plugin),
        )?.id ?? null)
      : null;

  const switchMode = (next: AgentMode) => {
    setPicked(null);
    void setMode(next);
  };

  const template = mode === 'team' ? BLANK : picked;

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[
              { label: t('title', 'AI employees'), to: paths.settings.agents, icon: IconRobot },
              {
                label:
                  mode === 'team'
                    ? t('add', 'New AI employee')
                    : t('add-customers', 'New customer agent'),
                to: paths.settings.agentNew,
              },
            ]}
          />
        </PageHeader.Start>
      </PageHeader>
      <ScrollArea className="flex-1">
        <div className="mx-auto max-w-3xl space-y-4 p-6">
          <ModeSwitch mode={mode} onChange={switchMode} />
          {loading || portals.isPending ? (
            <Spinner className="mx-auto my-12" />
          ) : template ? (
            <>
              {mode === 'customers' && (
                <Button variant="ghost" size="sm" onClick={() => setPicked(null)}>
                  <IconArrowLeft />
                  {t('templates', 'Templates')}
                </Button>
              )}
              <AgentForm
                key={`${mode}-${template.id ?? 'blank'}`}
                mode={mode}
                template={template}
                plugin={pluginOf(template)}
                portalId={portalOf(template)}
              />
            </>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {TEMPLATES.map((candidate) => (
                <TemplateCard
                  key={candidate.id ?? 'blank'}
                  template={candidate}
                  plugin={pluginOf(candidate)}
                  onPick={() => setPicked(candidate)}
                />
              ))}
            </div>
          )}
        </div>
      </ScrollArea>
    </PageContainer>
  );
};
