import { zodResolver } from '@hookform/resolvers/zod';
import { IconSend } from '@tabler/icons-react';
import { Button, ScrollArea, Spinner, Table, useToast } from 'erxes-ui';
import { useMemo, useState } from 'react';
import {
  FormProvider,
  type SubmitHandler,
  useFieldArray,
  useForm,
  type UseFormReturn,
} from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import type { User } from '@erxes/core-contract';
import { isApiError, messageOf } from '@erxes/core-contract/client';
import { useTeamMembersInvite } from '../useTeamMembers';
import { AddInviteRowButton } from './AddInviteRow';
import { InviteMemberContext } from './InviteMemberContext';
import { InviteRow } from './InviteRow';
import { InviteHeaderCheckbox } from './InviteRowCheckbox';
import { MemberRecordSwitches } from './MemberRecordSwitches';
import { useMemberRecords } from './useMemberRecords';
import { useInviteRoles } from '../../roles/useRoles';
import { inviteRow, type TUserForm, USER_SUBMIT_SCHEMA } from './inviteSchema';
import { InviteRowRemoveButton } from './RemoveButton';

/** Sends every row's invitation; a taken email marks its row. */
const useInviteSubmit = (form: UseFormReturn<TUserForm>, onSent: (users: User[]) => void) => {
  const { toast } = useToast();
  const { t } = useTranslation('settings', { keyPrefix: 'team-member' });
  const invite = useTeamMembersInvite();

  const submit: SubmitHandler<TUserForm> = (data) => {
    if (data.entries.length === 0) {
      toast({ title: t('add-at-least-one-email'), variant: 'destructive' });

      return;
    }

    invite.mutate(
      {
        entries: data.entries.map(({ email, password, role }) => ({
          email,
          role,
          password: password || undefined,
        })),
      },
      {
        onSuccess: ({ data: users }) => {
          toast({ title: t('invitation-sent'), variant: 'success' });
          onSent(users);
        },
        onError: (error) => {
          const taken = isApiError(error, 'TAKEN') ? (error.data.values ?? []) : [];

          // Point at the rows whose email is taken or repeated.
          data.entries.forEach((entry, index) => {
            if (taken.includes(entry.email.trim().toLowerCase())) {
              form.setError(`entries.${index}.email`, { message: messageOf(error) });
            }
          });
          toast({
            title: t('failed-to-send-invitation'),
            description: messageOf(error),
            variant: 'destructive',
          });
        },
      },
    );
  };

  return { submit, sending: invite.isPending };
};

/** A row per member, selectable, with buttons to add and remove rows. */
const InviteTable = ({ form }: { form: UseFormReturn<TUserForm> }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'team-member' });
  const [selectedUsers, setSelectedUsers] = useState<string[]>([]);
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'entries' });

  const selection = useMemo(
    () => ({ selectedUsers, setSelectedUsers, fields }),
    [selectedUsers, fields],
  );

  return (
    <Table variant="card" className="overflow-hidden">
      <InviteMemberContext.Provider value={selection}>
        <Table.Header>
          <Table.Row>
            <InviteHeaderCheckbox />
            <Table.Head>{t('email')}</Table.Head>
            <Table.Head>{t('password')}</Table.Head>
            <Table.Head>{t('role')}</Table.Head>
          </Table.Row>
        </Table.Header>
        <Table.Body className="overflow-hidden">
          {fields.map((field, index) => (
            <InviteRow userIndex={index} userId={field.id} key={field.id} />
          ))}
        </Table.Body>
        <Table.Footer>
          <tr>
            <td colSpan={4} className="p-4">
              <div className="flex w-full justify-center gap-4">
                <AddInviteRowButton append={append} />
                <InviteRowRemoveButton remove={remove} />
              </div>
            </td>
          </tr>
        </Table.Footer>
      </InviteMemberContext.Provider>
    </Table>
  );
};

/** A row per member, sent together. */
type InviteProps = { setIsOpen: (open: boolean) => void };

export function InviteForm(props: InviteProps) {
  const { choices, defaultRole } = useInviteRoles();
  const { t } = useTranslation('settings', { keyPrefix: 'team-member' });

  return choices.length ? (
    <InviteEntries {...props} defaultRole={defaultRole} />
  ) : (
    <p className="text-sm text-muted-foreground">{t('no-roles')}</p>
  );
}

const InviteEntries = ({ setIsOpen, defaultRole }: InviteProps & { defaultRole: string }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'team-member' });

  const form = useForm<TUserForm>({
    mode: 'onBlur',
    resolver: zodResolver(USER_SUBMIT_SCHEMA),
    defaultValues: { entries: [inviteRow(defaultRole)] },
  });

  const records = useMemberRecords();

  const { submit, sending } = useInviteSubmit(form, (users) => {
    void records.addAll(users);
    setIsOpen(false);
  });

  return (
    <FormProvider {...form}>
      <form onSubmit={(event) => void form.handleSubmit(submit)(event)} className="h-full">
        <ScrollArea className="max-h-100">
          <InviteTable form={form} />
        </ScrollArea>
        <div className="mt-3 flex flex-col gap-3">
          <MemberRecordSwitches places={records.places} set={records.set} />
        </div>
        <div className="mt-3 w-full flex gap-3 justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={() => setIsOpen(false)}
            disabled={sending}
          >
            {t('cancel', 'Cancel')}
          </Button>
          <Button type="submit" disabled={sending}>
            {sending ? <Spinner size="sm" /> : <IconSend size={16} />}
            {t('send-invites')}
          </Button>
        </div>
      </form>
    </FormProvider>
  );
};
