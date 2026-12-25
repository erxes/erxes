import type { ChatCall } from '@erxes/core-contract';
import { useTranslation } from 'react-i18next';
import { useSession } from '~/modules/auth/session';

type Person = ChatCall['people'][number];

/** Someone's name in a call. */
export const useCallName = () => {
  const { t } = useTranslation('chat');

  return (person: Pick<Person, 'name' | 'email'> | undefined) =>
    person?.name ?? person?.email ?? t('someone', 'Someone');
};

/** What a call goes by: its group, or the others it rang. */
export const useCallTitle = (call: ChatCall) => {
  const { user } = useSession();
  const nameOf = useCallName();

  return (
    call.channelName ??
    call.people
      .filter((person) => person.id !== user.id)
      .map(nameOf)
      .join(', ')
  );
};
