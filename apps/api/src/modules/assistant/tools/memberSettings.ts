import { NotificationSettingsChange } from '@erxes/core-contract';
import { CoreAppPath, opensCoreApp } from '@erxes/core-contract/authAppearance';
import { type Caller, db, enterScope, withOrg } from '@erxes/core-db';
import { z } from 'zod';
import { can } from '~/http/access';
import { agentTool } from '~/modules/agents/tool';
import type { InstalledPlugin } from '~/modules/apiTools/plugins';
import { refusal } from '~/modules/apiTools/results';
import { updateAppearance } from '~/modules/auth/account.service';
import { updateNotificationSettings } from '~/modules/notifications/settings.service';

type Member = Extract<Caller, { type: 'user' }>;

interface Self {
  orgId: string;
  caller: () => Promise<Member | null>;
  plugins: InstalledPlugin[];
}

const asMember = async <T>(self: Self, work: (member: Member) => Promise<T>) => {
  const member = await self.caller();

  if (!member)
    return refusal('UNAUTHORIZED', 'The member of this conversation is no longer active');

  return enterScope(member, self.orgId, () => withOrg(self.orgId, () => work(member)));
};

const opens = (self: Self, member: Member, path: CoreAppPath) =>
  opensCoreApp(path, (action) => can(member, action), self.plugins.length > 0);

export const memberSettingsTools = (self: Self) => [
  agentTool({
    name: 'setStartPage',
    description:
      'Set the app erxes opens on for the member: one of the apps they can open, or null for Home. Changes only their own account.',
    input: z.object({ page: CoreAppPath.nullable() }),
    execute: ({ page }) =>
      asMember(self, async (member) => {
        if (page !== null && !opens(self, member, page)) {
          return refusal('FORBIDDEN', `The member's role does not open ${page}`);
        }

        return { ok: true as const, appearance: await updateAppearance({ startPage: page }) };
      }),
  }),
  agentTool({
    name: 'updateNotificationSettings',
    description:
      'Change where the member gets each group of notifications (inbox, email for the inbox and email, or off) and their email and browser switches. Read the groups first with callApi notifications.settings. Changes only their own settings.',
    input: NotificationSettingsChange,
    execute: (change) =>
      asMember(self, async () => ({
        ok: true as const,
        settings: await updateNotificationSettings(db(), change),
      })),
  }),
];
