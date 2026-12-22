import type { PermissionInfo, Role } from '@erxes/core-contract';
import { useState } from 'react';
import { useRoleText } from './useRoles';

/** Unsaved edits; anything not edited shows the role as saved. */
type Draft = { name?: string; description?: string; granted?: Set<string>; giving?: Set<string> };

const difference = (original: string[], draft: Set<string>) =>
  original.filter((item) => !draft.has(item)).length +
  [...draft].filter((item) => !original.includes(item)).length;

export const useRoleDraft = (role: Role, catalog: PermissionInfo[]) => {
  const expand = (items: string[]) =>
    items.includes('*')
      ? catalog.filter((item) => !item.ownerOnly).map((item) => item.action)
      : items;

  const original = expand(role.permissions);
  const transferable = expand(role.grantablePermissions);
  const shown = useRoleText()(role);
  const [draft, setDraft] = useState<Draft>({});
  const granted = draft.granted ?? new Set(original);
  const giving = draft.giving ?? new Set(transferable);
  const name = draft.name ?? shown.name;
  const description = draft.description ?? shown.description ?? '';

  const actionsChanged = difference(original, granted);
  const grantsChanged = difference(transferable, giving);

  const changes =
    actionsChanged +
    grantsChanged +
    Number(name !== shown.name) +
    Number(description !== (shown.description ?? ''));

  const toggle = (actions: string[], on: boolean, give = false) => {
    const next = new Set(granted);
    const allowed = new Set(giving);

    for (const action of actions) {
      if (give) {
        if (on && next.has(action)) allowed.add(action);
        else allowed.delete(action);
      } else if (on) next.add(action);
      else {
        next.delete(action);
        allowed.delete(action);
      }
    }

    setDraft({ ...draft, granted: next, giving: allowed });
  };

  const input = {
    name: draft.name ?? role.name,
    description: draft.description === undefined ? role.description : draft.description || null,
    permissions: actionsChanged ? [...granted] : role.permissions,
    grantablePermissions: grantsChanged || actionsChanged ? [...giving] : role.grantablePermissions,
  };

  return {
    name,
    description,
    granted,
    giving,
    changes,
    toggle,
    input,
    reset: () => setDraft({}),
    change: (fields: Draft) => setDraft({ ...draft, ...fields }),
  };
};
