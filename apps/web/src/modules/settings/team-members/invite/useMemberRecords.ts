import type { User } from '@erxes/core-contract';
import { MemberRecordsAnswer } from '@erxes/core-contract';
import { messageOf } from '@erxes/core-contract/client';
import { useQuery } from '@tanstack/react-query';
import { pluginJson, toast } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCan } from '~/modules/auth/session';
import { pluginsQuery, usePluginText } from '~/modules/plugins/pluginText';

/** A plugin that keeps a record of its own for new members, HR's people for one. */
export interface MemberRecordPlace {
  plugin: string;
  label: string;
  on: boolean;
}

/** Where new members also go: each installed plugin that offers it and the member may add to. */
export const useMemberRecords = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'team-member' });
  const can = useCan();
  const text = usePluginText();
  const { data } = useQuery(pluginsQuery());
  const [off, setOff] = useState<string[]>([]);

  const places = (data?.data ?? []).flatMap(({ name, manifest, installation }) => {
    const records = manifest?.memberRecords;

    if (!records || installation?.status !== 'active' || !can(records.permission)) return [];

    return [{ plugin: name, label: text(name, records.label), on: !off.includes(name) }];
  });

  const set = (plugin: string, on: boolean) =>
    setOff((current) => (on ? current.filter((name) => name !== plugin) : [...current, plugin]));

  const addTo = async ({ plugin, label }: MemberRecordPlace, userIds: string[]) => {
    const failed = await pluginJson(plugin, '/memberRecords', MemberRecordsAnswer, {
      method: 'POST',
      json: { userIds },
    }).then(
      (answer) => answer.failed.map(({ message }) => message),
      (error: unknown) => [messageOf(error)],
    );

    if (!failed.length) return;

    // They are on the team either way: only this part needs doing again, in the plugin.
    toast({
      variant: 'destructive',
      title: t('member-records-failed', 'On the team, but not added to {{label}}', { label }),
      description: [...new Set(failed)].join('\n'),
    });
  };

  /** Adds the members core has just made to every place left on. */
  const addAll = async (users: Pick<User, 'id'>[]) => {
    const userIds = users.map(({ id }) => id);

    if (userIds.length) {
      await Promise.all(places.filter(({ on }) => on).map((place) => addTo(place, userIds)));
    }
  };

  return { places, set, addAll };
};
