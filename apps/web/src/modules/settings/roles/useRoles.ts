import type { Role } from '@erxes/core-contract';
import { useToast } from 'erxes-ui';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { useSession } from '~/modules/auth/session';
import enWorkspace from '~/i18n/locales/en/workspace.json';

/** The organisation's roles (built-in and custom). */
export const rolesQuery = () => orpc.roles.list.queryOptions({ staleTime: 60_000 });

/** The built-in roles' words as core seeds them, in English. */
const SEEDED = enWorkspace.roles.builtin;

const isBuiltin = (key: string): key is keyof typeof SEEDED => Object.hasOwn(SEEDED, key);

/**
 * A role as the member reads it: a built-in role's seeded name and description in the member's
 * language; words the organisation wrote itself as written.
 */
export const useRoleText = () => {
  const { t } = useTranslation('workspace', { keyPrefix: 'roles.builtin' });

  return (role: Role): Role => {
    if (!isBuiltin(role.key)) return role;

    const seeded = SEEDED[role.key];

    return {
      ...role,
      name: role.name === seeded.name ? t(`${role.key}.name`) : role.name,
      description:
        role.description === seeded.description ? t(`${role.key}.description`) : role.description,
    };
  };
};

/** The roles, as the member reads them, and a role's name by key. */
export const useRoles = () => {
  const { data } = useQuery(rolesQuery());
  const { t } = useTranslation('workspace', { keyPrefix: 'roles.builtin' });
  const roleText = useRoleText();

  const roles = (data?.data ?? []).map(roleText);
  const byKey = new Map(roles.map((role) => [role.key, role]));

  return {
    roles,
    /** A role's name; built-in keys read well on their own until the list loads. */
    roleName: (key: string) => byKey.get(key)?.name ?? (isBuiltin(key) ? t(`${key}.name`) : '…'),
  };
};

const has = (actions: string[] = [], action: string) =>
  actions.includes('*') || actions.includes(action);

/** A role is assigned as a whole. Never offer a role that would be silently trimmed. */
export const useRoleAccess = () => {
  const { user } = useSession();
  const { roles, roleName } = useRoles();
  const own = roles.find((role) => role.key === user.role);

  const canGive = (action: string) =>
    has(own?.permissions, action) && has(own?.grantablePermissions, action);

  const assignable = roles.filter(
    (role) => role.permissions.every(canGive) && (role.key !== 'owner' || user.role === 'owner'),
  );

  const manageable = (key: string) => {
    const current = roles.find((role) => role.key === key);

    return (
      current?.permissions.every((action) => has(own?.permissions, action)) &&
      current.grantablePermissions.every(canGive)
    );
  };

  return { assignable, canGive, manageable, roleName };
};

export const useInviteRoles = () => {
  const { assignable } = useRoleAccess();
  const choices = assignable.filter((role) => role.key !== 'owner');
  const defaultRole = choices.some((role) => role.key === 'member') ? 'member' : '';

  return { choices, defaultRole };
};

export const useRoleMutations = (
  role: Role,
  onSaved: (key: string) => void,
  onClose: () => void,
) => {
  const { t } = useTranslation('settings', { keyPrefix: 'roles' });
  const { toast } = useToast();
  const client = useQueryClient();

  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: orpc.roles.key() }),
      // My own permissions may have changed.
      client.invalidateQueries({ queryKey: orpc.auth.me.key() }),
    ]);

  const onError = (error: Error) =>
    toast({
      variant: 'destructive',
      title: t('failed', 'Could not save the role'),
      description: messageOf(error),
    });

  const save = useMutation({
    mutationFn: (
      input: Pick<Role, 'name' | 'description' | 'permissions' | 'grantablePermissions'>,
    ) =>
      role.key
        ? orpc.roles.update.call({ key: role.key, ...input })
        : orpc.roles.create.call(input),
    onSuccess: async (saved) => {
      await refresh();
      onSaved(saved.key);
      toast({ title: t('saved', 'Role saved') });
    },
    onError,
  });

  const remove = useMutation(
    orpc.roles.remove.mutationOptions({
      onSuccess: async () => {
        await refresh();
        onClose();
      },
      onError,
    }),
  );

  return { save, removeRole: () => remove.mutate({ key: role.key }) };
};
