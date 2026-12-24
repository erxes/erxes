import type { PermissionInfo, Role } from '@erxes/core-contract';
import { useState } from 'react';
import { useRoleText } from './useRoles';

/** Unsaved edits; anything not edited shows the role as saved. */
type Draft = { name?: string; description?: string; granted?: Set<string> };

const difference = (original: string[], draft: Set<string>) =>
  original.filter((item) => !draft.has(item)).length +
  [...draft].filter((item) => !original.includes(item)).length;

export const useRoleDraft = (role: Role, catalog: PermissionInfo[]) => {
  const original = role.permissions.includes('*')
    ? catalog.filter((item) => !item.ownerOnly).map((item) => item.action)
    : role.permissions;

  const shown = useRoleText()(role);
  const [draft, setDraft] = useState<Draft>({});
  const granted = draft.granted ?? new Set(original);
  const name = draft.name ?? shown.name;
  const description = draft.description ?? shown.description ?? '';

  const actionsChanged = difference(original, granted);

  const changes =
    actionsChanged +
    Number(name !== shown.name) +
    Number(description !== (shown.description ?? ''));

  const toggle = (actions: string[], on: boolean) => {
    const next = new Set(granted);

    for (const action of actions) {
      if (on) next.add(action);
      else next.delete(action);
    }

    setDraft({ ...draft, granted: next });
  };

  const input = {
    name: draft.name ?? role.name,
    description: draft.description === undefined ? role.description : draft.description || null,
    permissions: actionsChanged ? [...granted] : role.permissions,
  };

  return {
    name,
    description,
    granted,
    changes,
    toggle,
    input,
    reset: () => setDraft({}),
    change: (fields: Draft) => setDraft({ ...draft, ...fields }),
  };
};
