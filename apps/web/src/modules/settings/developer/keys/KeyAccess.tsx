import {
  IconAdjustmentsHorizontal,
  IconDatabase,
  IconEye,
  IconPencil,
  IconSettings,
} from '@tabler/icons-react';
import { Badge, ChoiceboxGroup, Collapsible, Form } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '~/modules/auth/session';
import { AreaRow, PluginRows } from './AccessRows';
import { AppRows } from './AppRows';
import { McpRows } from './McpRows';
import {
  areasOf,
  isLimited,
  type KeyDraft,
  type KeyKind,
  type Preset,
  presetAccess,
} from './keyDraft';
import { Choice, type DraftProps } from './keyParts';
import { useGiver } from './useKeyPlugins';

/** Regular or management. A management key needs an owner or admin, and an expiry. */
export const KindSection = ({ draft, onChange, app }: DraftProps & { app?: boolean }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'api-keys.form' });
  const giver = useGiver();
  const { user } = useSession();
  const setupAllowed = user.role === 'owner' || user.role === 'admin';

  const setKind = (kind: KeyKind) =>
    onChange({
      ...draft,
      kind,
      preset: draft.preset === 'custom' ? 'read' : draft.preset,
      ...presetAccess(kind, draft.preset === 'write' ? 'write' : 'read', giver),
      lifetime: kind === 'management' && draft.lifetime === null ? 90 : draft.lifetime,
    });

  return (
    <Form.Section title={t('kind-title', 'What is it for?')}>
      <ChoiceboxGroup
        direction="row"
        value={draft.kind}
        onValueChange={(value) => setKind(value === 'management' ? 'management' : 'regular')}
        className="flex-col sm:flex-row"
      >
        <ChoiceboxGroup.Item value="regular">
          <Choice
            icon={IconDatabase}
            title={app ? t('regular-app', 'Data') : t('regular', 'Regular key')}
            text={t(
              'regular-text',
              'Works with data: contacts, products, payments, files, automations, plugins.',
            )}
          />
        </ChoiceboxGroup.Item>
        <ChoiceboxGroup.Item value="management" disabled={!setupAllowed}>
          <Choice
            icon={IconSettings}
            title={app ? t('management-app', 'Management') : t('management', 'Management key')}
            text={
              setupAllowed
                ? t('management-text', 'Sets up the organization. Never sees customers.')
                : t('management-owner', 'Only an owner or admin can make one.')
            }
          />
        </ChoiceboxGroup.Item>
      </ChoiceboxGroup>
    </Form.Section>
  );
};

const AccessMatrix = ({
  draft,
  onRows,
  onChange,
}: {
  draft: KeyDraft;
  onRows: (next: KeyDraft) => void;
  onChange: (next: KeyDraft) => void;
}) => (
  <>
    {areasOf(draft.kind).map((area) => (
      <AreaRow key={area} area={area} draft={draft} onChange={onRows} />
    ))}
    <PluginRows draft={draft} onChange={onRows} />
    <AppRows draft={draft} onChange={onChange} />
    <McpRows draft={draft} onChange={onChange} />
  </>
);

const AccessSummary = ({ draft }: { draft: KeyDraft }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'api-keys.form' });
  const areas = areasOf(draft.kind).filter((area) => draft.areas[area]).length;
  const plugins = Object.keys(draft.plugins).length;
  const connected = draft.integrations.length + draft.mcpServers.length;

  const parts = [
    areas > 0 ? t('summary-areas', { count: areas, defaultValue: '{{count}} areas' }) : null,
    plugins > 0
      ? t('summary-plugins', { count: plugins, defaultValue: '{{count}} plugins' })
      : null,
    connected > 0
      ? t('summary-connected', { count: connected, defaultValue: '{{count}} connected' })
      : null,
  ].filter(Boolean);

  return (
    <Badge variant="secondary">
      {parts.length ? parts.join(' · ') : t('summary-none', 'No access')}
    </Badge>
  );
};

const AccessPresets = ({
  preset,
  agent,
  onPick,
}: {
  preset: Preset;
  agent: boolean;
  onPick: (preset: Preset) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'api-keys.form' });

  return (
    <ChoiceboxGroup
      direction="row"
      value={preset}
      onValueChange={(value) => onPick(value === 'write' || value === 'custom' ? value : 'read')}
      className="flex-col sm:flex-row"
    >
      <ChoiceboxGroup.Item value="read">
        <Choice
          icon={IconEye}
          title={t('read-only', 'Read only')}
          text={t('read-only-text', 'Looks, never changes.')}
        />
      </ChoiceboxGroup.Item>
      <ChoiceboxGroup.Item value="write">
        <Choice
          icon={IconPencil}
          title={t('read-write', 'Read and write')}
          text={t('read-write-text', 'Looks and changes.')}
        />
      </ChoiceboxGroup.Item>
      <ChoiceboxGroup.Item value="custom">
        <Choice
          icon={IconAdjustmentsHorizontal}
          title={t('custom', 'Custom')}
          text={
            agent
              ? t('custom-agent-text', 'Pick each area.')
              : t('custom-text', 'Area by area, call by call.')
          }
        />
      </ChoiceboxGroup.Item>
    </ChoiceboxGroup>
  );
};

/** Read only, read and write, or area by area and plugin by plugin. */
export const AccessSection = ({
  draft,
  onChange,
  agent = false,
  collapsible = false,
}: DraftProps & { agent?: boolean; collapsible?: boolean }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'api-keys.form' });
  const giver = useGiver();
  const [open, setOpen] = useState(false);

  const setRows = (next: KeyDraft) => onChange({ ...next, preset: 'custom' });

  const setPreset = (preset: Preset) => {
    if (collapsible) setOpen(preset === 'custom');

    onChange({
      ...draft,
      preset,
      ...(preset === 'custom' ? {} : presetAccess(draft.kind, preset, giver)),
    });
  };

  return (
    <Form.Section
      title={t('access-title', 'What can it do?')}
      description={
        agent || collapsible
          ? undefined
          : t(
              'access-text',
              'Start from a preset, then change any area below. "Choose" picks single API calls.',
            )
      }
    >
      <AccessPresets preset={draft.preset} agent={agent} onPick={setPreset} />
      {isLimited(draft) && (
        <p className="text-xs text-muted-foreground">
          {t(
            'not-limited',
            'Payments, files, automations and plugins are off: this key sees only some contacts (see Limits).',
          )}
        </p>
      )}
      {collapsible ? (
        <div className="rounded-lg border">
          <Collapsible open={open} onOpenChange={setOpen}>
            <Collapsible.Trigger className="w-full">
              <span className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-muted/50">
                <span className="flex items-center gap-2 font-medium">
                  <span className="text-muted-foreground">
                    <Collapsible.TriggerIcon className="size-3.5" />
                  </span>
                  {t('customize-access', 'Customize access')}
                </span>
                <AccessSummary draft={draft} />
              </span>
            </Collapsible.Trigger>
            <Collapsible.Panel>
              <div className="divide-y border-t px-4">
                <AccessMatrix draft={draft} onRows={setRows} onChange={onChange} />
              </div>
            </Collapsible.Panel>
          </Collapsible>
        </div>
      ) : (
        <div className="divide-y rounded-lg border px-4">
          <AccessMatrix draft={draft} onRows={setRows} onChange={onChange} />
        </div>
      )}
    </Form.Section>
  );
};
