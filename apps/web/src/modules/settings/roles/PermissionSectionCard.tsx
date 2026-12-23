import type { PermissionInfo, PermissionSet } from '@erxes/core-contract';
import { IconLock } from '@tabler/icons-react';
import { Badge, Button, Checkbox, Collapsible } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { countGranted, type PermissionGroup, type PermissionSection } from './permissionSections';

export type Access = {
  granted: Set<string>;
  giving: Set<string>;
  editable: boolean;
  canGive: (action: string) => boolean;
  onChange: (actions: string[], on: boolean, give?: boolean) => void;
};

export const columns =
  'grid grid-cols-[minmax(0,1fr)_20%_26%] items-center gap-1 px-2 sm:grid-cols-[minmax(0,1fr)_18%_24%] sm:px-4';

const PermissionRow = ({ permission, access }: { permission: PermissionInfo; access: Access }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'roles' });
  const { action, label, description, ownerOnly } = permission;
  const { granted, giving, editable, canGive, onChange } = access;
  const enabled = granted.has(action);
  const locked = !editable || !canGive(action);
  const hint = editable && !canGive(action) ? t('outside-limit') : undefined;

  return (
    <div className={columns + ' min-h-11 border-t border-border/60 py-1 text-sm hover:bg-muted/30'}>
      <div title={hint ?? action} className="min-w-0 wrap-anywhere">
        {label}
        {hint && !ownerOnly && (
          <IconLock className="ml-1 inline size-3.5 text-muted-foreground" aria-label={hint} />
        )}
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      {ownerOnly ? (
        <div className="col-span-2 text-center">
          <Badge variant="secondary">{t('owner-only')}</Badge>
        </div>
      ) : (
        <>
          <div
            className="mx-auto flex size-9 items-center justify-center rounded-md hover:bg-muted"
            title={hint}
          >
            <Checkbox
              className="relative cursor-pointer after:absolute after:-inset-2"
              checked={enabled}
              disabled={locked}
              aria-label={t('can-do') + ' — ' + label}
              onCheckedChange={(on) => onChange([action], on)}
            />
          </div>
          <div
            className="mx-auto flex size-9 items-center justify-center rounded-md hover:bg-muted"
            title={hint ?? (!enabled ? t('requires-do') : undefined)}
          >
            <Checkbox
              className="relative cursor-pointer after:absolute after:-inset-2"
              checked={giving.has(action)}
              disabled={locked || !enabled}
              aria-label={t('can-give') + ' — ' + label}
              onCheckedChange={(on) => onChange([action], on, true)}
            />
          </div>
        </>
      )}
    </div>
  );
};

const BulkAction = ({
  permissions,
  access,
  name,
}: {
  permissions: PermissionInfo[];
  access: Access;
  name: string;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'roles' });

  const actions = permissions
    .filter((item) => !item.ownerOnly && access.canGive(item.action))
    .map((item) => item.action);

  if (!access.editable || actions.length < 2) return null;
  const all = actions.every((action) => access.granted.has(action));
  const label = all ? t('clear') : t('select');

  return (
    <Button
      variant="ghost"
      size="sm"
      tone="muted"
      aria-label={label + ' — ' + name}
      onClick={() => access.onChange(actions, !all)}
    >
      {label}
    </Button>
  );
};

const GroupBlock = ({ group, access }: { group: PermissionGroup; access: Access }) => (
  <section>
    <div className="flex min-h-10 items-center justify-between gap-2 border-t bg-muted/40 px-2 sm:px-4">
      <h3 className="text-sm font-medium">{group.name}</h3>
      <BulkAction permissions={group.permissions} access={access} name={group.name} />
    </div>
    {group.permissions.map((permission) => (
      <PermissionRow key={permission.action} permission={permission} access={access} />
    ))}
  </section>
);

const SetChips = ({ sets, access }: { sets: PermissionSet[]; access: Access }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'roles' });

  return (
    <div className="flex flex-wrap items-center gap-1.5 border-t px-4 py-2.5">
      <span className="text-xs text-muted-foreground">{t('sets')}</span>
      {sets.map((set) => {
        const on = set.permissions.every((action) => access.granted.has(action));

        return (
          <Button
            key={set.key}
            size="sm"
            variant={on ? 'secondary' : 'outline'}
            aria-pressed={on}
            disabled={!access.editable || !set.permissions.every(access.canGive)}
            title={set.description ?? t('set-count', { count: set.permissions.length })}
            onClick={() => access.onChange(set.permissions, !on)}
          >
            {set.label}
          </Button>
        );
      })}
    </div>
  );
};

export const SectionCard = ({
  section,
  single,
  open,
  onOpenChange,
  ...access
}: Access & {
  section: PermissionSection;
  single: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) =>
  single ? (
    <>
      {section.groups.map((group) => (
        <GroupBlock key={group.name} group={group} access={access} />
      ))}
    </>
  ) : (
    <Collapsible open={open} onOpenChange={onOpenChange} className="group">
      <div className="flex items-center gap-2 px-2 py-1">
        <Collapsible.Trigger
          render={<Button variant="ghost" className="min-w-0 flex-1 justify-start" />}
        >
          <Collapsible.TriggerIcon className="size-3 shrink-0" />
          <span className="truncate font-medium">{section.title}</span>
          <span className="text-xs font-normal text-muted-foreground tabular-nums">
            {countGranted(section.actions, access.granted)} / {section.actions.length}
          </span>
        </Collapsible.Trigger>
        <BulkAction
          permissions={section.groups.flatMap((group) => group.permissions)}
          access={access}
          name={section.title}
        />
      </div>
      <Collapsible.Panel>
        {section.sets.length > 0 && <SetChips sets={section.sets} access={access} />}
        {section.groups.map((group) => (
          <GroupBlock key={group.name} group={group} access={access} />
        ))}
      </Collapsible.Panel>
    </Collapsible>
  );
