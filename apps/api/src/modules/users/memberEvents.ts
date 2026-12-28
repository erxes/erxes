import type { Db } from '@erxes/core-db';
import { publishCoreEvents } from '~/modules/events/events.service';
import type { UserRow } from './userRows';

/**
 * `core.user.<action>` for each member, naming the fields that changed, never their values: a
 * subscriber with `users:read` reads the member from core. Call it wherever a member is added, or
 * their profile, role, status or sign-in changes.
 */
export const publishMemberEvents = (
  client: Db,
  action: 'created' | 'updated' | 'disabled' | 'enabled',
  members: Pick<UserRow, 'id' | 'kind'>[],
  changed: string[] = [],
) =>
  publishCoreEvents(
    client,
    members.map(({ id, kind }) => ({
      type: `core.user.${action}`,
      entityType: 'user',
      entityId: id,
      payload: { kind, changed },
    })),
  );
