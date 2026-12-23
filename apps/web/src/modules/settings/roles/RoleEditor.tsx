import type { PermissionInfo, Role } from '@erxes/core-contract';
import { IconArrowLeft, IconPencil, IconTrash } from '@tabler/icons-react';
import { Button, Input, Textarea, useConfirm } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PermissionBrowser } from './PermissionBrowser';
import { useCan } from '~/modules/auth/session';
import { useRoleAccess, useRoleMutations } from './useRoles';
import { useRoleDraft } from './useRoleDraft';

const EverythingNote = ({ owner }: { owner: boolean }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'roles' });

  return (
    <p className="rounded-md border bg-muted/40 p-3 text-sm">
      {owner
        ? t(
            'owner-everything',
            'Owners can do everything, including owner-only actions (plugins, audit retention).',
          )
        : t(
            'admin-everything',
            'Admins can do everything except owner-only actions — including whatever plugins add later.',
          )}
    </p>
  );
};

const RoleNameFields = ({
  name,
  description,
  onChange,
}: {
  name: string;
  description: string;
  onChange: (change: { name?: string; description?: string }) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'roles' });

  return (
    <>
      <Input
        value={name}
        onChange={(event) => onChange({ name: event.target.value })}
        placeholder={t('name')}
        text="title"
        aria-label={t('name', 'Name')}
        maxLength={60}
      />
      <Textarea
        value={description}
        onChange={(event) => onChange({ description: event.target.value })}
        placeholder={t('description-placeholder', 'What is this role for?')}
        aria-label={t('description-placeholder', 'What is this role for?')}
        maxLength={300}
        rows={2}
      />
    </>
  );
};

const DeleteRole = ({ role, onRemove }: { role: Role; onRemove: () => void }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'roles' });
  const { confirm } = useConfirm();

  const inUse = role.members > 0;

  const label = inUse
    ? t('delete-in-use', 'Give its {{count}} members another role before deleting it', {
        count: role.members,
      })
    : t('delete', 'Delete');

  return (
    <Button
      variant="ghost"
      tone="muted"
      size="icon"
      disabled={inUse}
      aria-label={label}
      title={label}
      onClick={() =>
        void confirm({
          message: t('delete-confirm', 'Delete the role “{{name}}”?', { name: role.name }),
          options: { okLabel: t('delete', 'Delete'), variants: { ok: 'destructive' } },
        }).then(onRemove)
      }
    >
      <IconTrash />
    </Button>
  );
};

/** Pinned under the list while the role has unsaved edits. */
const SaveBar = ({
  changes,
  saving,
  canSave,
  onDiscard,
  onSave,
}: {
  changes: number;
  saving: boolean;
  canSave: boolean;
  onDiscard: () => void;
  onSave: () => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'roles' });

  return (
    <div className="sticky bottom-0 z-10 -mb-6 flex items-center gap-3 border-t bg-background/95 px-1 py-3 backdrop-blur">
      <span className="flex-1 text-sm text-muted-foreground">
        {t('unsaved', '{{count}} unsaved changes', { count: changes })}
      </span>
      <Button variant="ghost" disabled={saving} onClick={onDiscard}>
        {t('discard', 'Discard')}
      </Button>
      <Button disabled={!canSave} onClick={onSave}>
        {t('save', 'Save')}
      </Button>
    </div>
  );
};

const RoleHeading = ({
  role,
  draft,
  editing,
  editable,
  edit,
  removeRole,
}: {
  role: Role;
  draft: ReturnType<typeof useRoleDraft>;
  editing: boolean;
  editable: boolean;
  edit: () => void;
  removeRole: () => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'roles' });

  return (
    <div className="flex items-start gap-2">
      <div className="min-w-0 flex-1 space-y-1.5">
        {editing && editable ? (
          <RoleNameFields
            name={draft.name}
            description={draft.description}
            onChange={draft.change}
          />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="wrap-anywhere text-xl font-semibold">{draft.name}</h1>
              {editable && (
                <Button
                  size="icon"
                  variant="ghost"
                  tone="muted"
                  aria-label={t('edit-role')}
                  onClick={edit}
                >
                  <IconPencil />
                </Button>
              )}
              <span className="text-xs text-muted-foreground">
                {t('members', { count: role.members })}
              </span>
            </div>
            {draft.description && (
              <p className="wrap-anywhere text-sm text-muted-foreground">{draft.description}</p>
            )}
          </>
        )}
      </div>
      {editable && role.key && !role.builtin && <DeleteRole role={role} onRemove={removeRole} />}
    </div>
  );
};

const GrantHelp = ({
  draft,
  editable,
}: {
  draft: ReturnType<typeof useRoleDraft>;
  editable: boolean;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'roles' });

  const canAssign = ['team.invite', 'team.manage', 'roles.manage'].some((action) =>
    draft.granted.has(action),
  );

  const message = draft.giving.size > 0 && !canAssign ? t('grant-requires-team') : t('grant-help');

  return (
    <output className="block text-sm text-muted-foreground">
      {editable ? message : t('read-only')}
    </output>
  );
};

type EditorProps = {
  role: Role;
  catalog: PermissionInfo[];
  onClose: () => void;
  onSaved: (key: string) => void;
};

export const RoleEditor = ({ role, catalog, onClose, onSaved }: EditorProps) => {
  const { t } = useTranslation('settings', { keyPrefix: 'roles' });
  const { confirm } = useConfirm();
  const can = useCan();
  const { canGive } = useRoleAccess();
  const draft = useRoleDraft(role, catalog);
  const [editing, setEditing] = useState(!role.key);
  const editable = can('roles.manage') && role.editable && role.permissions.every(canGive);

  const { save, removeRole } = useRoleMutations(
    role,
    (key) => {
      draft.reset();
      setEditing(false);
      onSaved(key);
    },
    onClose,
  );

  const back = () => {
    if (!draft.changes) return onClose();
    void confirm({
      message: t('leave-confirm'),
      options: { okLabel: t('discard'), variants: { ok: 'destructive' } },
    }).then(onClose);
  };

  return (
    <div className="space-y-4">
      <Button
        variant="ghost"
        size="sm"
        tone="muted"
        className="-ml-2"
        onClick={back}
        disabled={save.isPending}
      >
        <IconArrowLeft />
        {t('title')}
      </Button>
      <RoleHeading
        role={role}
        draft={draft}
        editing={editing}
        editable={editable}
        edit={() => setEditing(true)}
        removeRole={removeRole}
      />
      {!role.editable ? (
        <EverythingNote owner={role.key === 'owner'} />
      ) : (
        <>
          <GrantHelp draft={draft} editable={editable} />
          <PermissionBrowser
            catalog={catalog}
            granted={draft.granted}
            giving={draft.giving}
            editable={editable && !save.isPending}
            canGive={canGive}
            onChange={draft.toggle}
          />
        </>
      )}
      {editable && (editing || draft.changes > 0) && (
        <SaveBar
          changes={draft.changes}
          saving={save.isPending}
          canSave={!save.isPending && draft.changes > 0 && Boolean(draft.name.trim())}
          onDiscard={() => {
            if (!role.key) return onClose();
            draft.reset();
            setEditing(false);
          }}
          onSave={() => save.mutate(draft.input)}
        />
      )}
    </div>
  );
};
