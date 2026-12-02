import type { CustomerAccount } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconTrash, IconWorldWww } from '@tabler/icons-react';
import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, PanelSection, useConfirm, useFormat, useToast } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useCan } from '~/modules/auth/session';

/** Deletes one of the customer's portal accounts; the customer stays. */
const useAccountRemove = (customerId: string) => {
  const { t } = useTranslation('contact', { keyPrefix: 'accounts' });
  const client = useQueryClient();
  const { toast } = useToast();

  return useMutation(
    orpc.customerAccounts.remove.mutationOptions({
      onSuccess: () => {
        void client.invalidateQueries({
          queryKey: orpc.customerAccounts.list.key({ input: { customerId } }),
        });
        toast({ variant: 'success', title: t('deleted', 'Account deleted') });
      },
      onError: (error) =>
        toast({
          variant: 'destructive',
          title: t('delete-failed', 'Could not delete the account'),
          description: messageOf(error),
        }),
    }),
  );
};

/** One portal the customer signed up on: its logins, and when they last signed in. */
const AccountRow = ({
  account,
  onRemove,
}: {
  account: CustomerAccount;
  onRemove?: (account: CustomerAccount) => void;
}) => {
  const { t } = useTranslation('contact', { keyPrefix: 'accounts' });
  const fmt = useFormat();

  return (
    <li className="space-y-1 rounded-md border px-3 py-2 text-sm">
      <div className="flex items-center gap-2">
        <IconWorldWww className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate font-medium">{account.portalName}</span>
        {onRemove && (
          <Button
            variant="ghost"
            size="icon"
            className="size-6 shrink-0"
            aria-label={t('delete', 'Delete account')}
            title={t('delete', 'Delete account')}
            onClick={() => onRemove(account)}
          >
            <IconTrash className="size-4" />
          </Button>
        )}
      </div>
      <p className="truncate text-muted-foreground">{account.logins.join(', ')}</p>
      <p className="text-xs text-muted-foreground">
        {account.lastSignedInAt
          ? t('last-signed-in', 'Last signed in {{when}}', {
              when: fmt.dateTime(account.lastSignedInAt),
            })
          : t('never-signed-in', 'Never signed in')}
        {' · '}
        {t('sessions', '{{count}} signed in now', { count: account.sessions })}
      </p>
    </li>
  );
};

/** The portals the customer signed up on, one account each; nothing when there are none. */
export const CustomerAccountsSection = ({ customerId }: { customerId: string }) => {
  const { t } = useTranslation('contact', { keyPrefix: 'accounts' });
  const can = useCan();
  const { confirm } = useConfirm();
  const remove = useAccountRemove(customerId);

  const accounts = useQuery(
    orpc.customerAccounts.list.queryOptions({
      input: can('contacts.view') ? { customerId } : skipToken,
    }),
  );

  const rows = accounts.data?.data ?? [];

  if (!rows.length) return null;

  const onRemove = (account: CustomerAccount) =>
    void confirm({
      message: t(
        'confirm-delete',
        'Delete their account on {{portal}}? They are signed out and can no longer sign in with {{logins}}. The customer and their orders stay.',
        { portal: account.portalName, logins: account.logins.join(', ') },
      ),
    }).then(() => remove.mutate({ customerId, id: account.id }));

  return (
    <PanelSection title={t('title', 'Accounts')} nested>
      <ul className="space-y-2 pb-2">
        {rows.map((account) => (
          <AccountRow
            key={account.id}
            account={account}
            onRemove={can('contacts.delete') ? onRemove : undefined}
          />
        ))}
      </ul>
    </PanelSection>
  );
};
