import type { EbarimtPurchaseLink } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { EBARIMT_ITC_ENVIRONMENTS } from '@erxes/core-contract/ebarimtValues';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Input, Select, Spinner, useConfirm, useToast } from 'erxes-ui';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Field } from './EbarimtRuleFields';

type Environment = keyof typeof EBARIMT_ITC_ENVIRONMENTS;

const ENVIRONMENTS = ['production', 'staging'] as const satisfies Environment[];

/** The tax office's environment a link's addresses are, else the live one. */
const environmentOf = (link: EbarimtPurchaseLink | null): Environment =>
  link?.authUrl === EBARIMT_ITC_ENVIRONMENTS.staging.authUrl ? 'staging' : 'production';

/** A text input with its label and hint; `secret` hides what is typed. */
const TextField = ({
  label,
  hint,
  value,
  secret = false,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string;
  secret?: boolean;
  onChange: (value: string) => void;
}) => {
  const id = useId();

  return (
    <Field htmlFor={id} label={label} hint={hint}>
      <Input
        id={id}
        value={value}
        {...(secret && { type: 'password', autoComplete: 'new-password' })}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  );
};

/** The tax office's live service, or its test one. */
const EnvironmentField = ({
  value,
  onChange,
}: {
  value: Environment;
  onChange: (value: Environment) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.ebarimt.purchases' });
  const id = useId();

  return (
    <Field htmlFor={id} label={t('environment', 'Environment')}>
      <Select
        value={value}
        onValueChange={(next) => onChange(next === 'staging' ? 'staging' : 'production')}
      >
        <Select.Trigger id={id}>
          <Select.Value />
        </Select.Trigger>
        <Select.Content>
          {ENVIRONMENTS.map((option) => (
            <Select.Item key={option} value={option}>
              {option === 'staging' ? t('staging', 'Test (staging)') : t('production', 'Live')}
            </Select.Item>
          ))}
        </Select.Content>
      </Select>
    </Field>
  );
};

const useLinkChanged = (ebarimtId: string, onDone: () => void) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.ebarimt.purchases' });
  const { toast } = useToast();
  const client = useQueryClient();

  return {
    onSuccess: () => {
      void client.invalidateQueries({
        queryKey: orpc.ebarimt.purchaseLink.key({ input: { ebarimtId } }),
      });
      onDone();
    },
    onError: (error: unknown) =>
      toast({
        variant: 'destructive',
        title: t('link-failed', 'Could not link the eBarimt user'),
        description: messageOf(error),
      }),
  };
};

/**
 * The company's eBarimt user, its password and the API key the tax office issued. Saving signs in
 * first; a password or key left empty keeps the one saved.
 */
const LinkForm = ({
  ebarimtId,
  link,
  onDone,
}: {
  ebarimtId: string;
  link: EbarimtPurchaseLink | null;
  onDone: () => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.ebarimt.purchases' });
  const [environment, setEnvironment] = useState(() => environmentOf(link));
  const [username, setUsername] = useState(link?.username ?? '');
  const [password, setPassword] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [regNo, setRegNo] = useState(link?.regNo ?? '');

  const save = useMutation(
    orpc.ebarimt.savePurchaseLink.mutationOptions(useLinkChanged(ebarimtId, onDone)),
  );

  const kept = link ? t('kept', 'Leave empty to keep the saved one') : undefined;

  return (
    <form
      className="grid gap-3 rounded-lg border p-4 md:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate({
          ebarimtId,
          ...EBARIMT_ITC_ENVIRONMENTS[environment],
          username,
          regNo,
          ...(password && { password }),
          ...(apiKey && { apiKey }),
        });
      }}
    >
      <EnvironmentField value={environment} onChange={setEnvironment} />
      <TextField
        label={t('username', 'eBarimt user')}
        hint={t('username-hint', 'The user the company signs in to eBarimt with')}
        value={username}
        onChange={setUsername}
      />
      <TextField
        secret
        label={t('password', 'Password')}
        hint={kept}
        value={password}
        onChange={setPassword}
      />
      <TextField
        secret
        label={t('api-key', 'API key')}
        hint={kept ?? t('api-key-hint', 'The tax office issues it on a letter from the company')}
        value={apiKey}
        onChange={setApiKey}
      />
      <TextField
        label={t('reg-no', 'Registration number')}
        hint={t('reg-no-hint', 'Only when the user signs in for several companies')}
        value={regNo}
        onChange={setRegNo}
      />
      <div className="flex items-end justify-end gap-2">
        {link && (
          <Button type="button" variant="ghost" onClick={onDone}>
            {t('cancel', 'Cancel')}
          </Button>
        )}
        <Button type="submit" disabled={!username.trim() || save.isPending}>
          {save.isPending ? <Spinner size="sm" /> : t('link', 'Sign in and save')}
        </Button>
      </div>
    </form>
  );
};

/** Forgets the eBarimt user, after asking; the purchases fetched stay. */
const Unlink = ({ ebarimtId }: { ebarimtId: string }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.ebarimt.purchases' });
  const { confirm } = useConfirm();

  const remove = useMutation(
    orpc.ebarimt.removePurchaseLink.mutationOptions(useLinkChanged(ebarimtId, () => undefined)),
  );

  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={remove.isPending}
      onClick={() =>
        void confirm({
          message: t('unlink-confirm', 'Forget the eBarimt user? The purchases fetched stay.'),
        }).then(() => remove.mutate({ ebarimtId }))
      }
    >
      {t('unlink', 'Unlink')}
    </Button>
  );
};

/** Who the purchases are fetched as; staff who set integrations up link or change the user. */
export const PurchaseLinkSection = ({
  ebarimtId,
  link,
  canManage,
}: {
  ebarimtId: string;
  link: EbarimtPurchaseLink | null;
  canManage: boolean;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.ebarimt.purchases' });
  const [editing, setEditing] = useState(false);

  if (canManage && (!link || editing)) {
    return <LinkForm ebarimtId={ebarimtId} link={link} onDone={() => setEditing(false)} />;
  }

  if (!link) {
    return (
      <p className="rounded-lg border p-4 text-sm text-muted-foreground">
        {t(
          'not-linked',
          'Someone who sets integrations up links the company’s eBarimt user first.',
        )}
      </p>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border px-4 py-3 text-sm">
      <span className="min-w-0 flex-1 truncate">
        {t('linked-as', 'Fetched as {{username}}', { username: link.username })}
        {environmentOf(link) === 'staging' && ` · ${t('staging', 'Test (staging)')}`}
        {link.regNo && ` · ${t('reg-no', 'Registration number')} ${link.regNo}`}
      </span>
      {canManage && (
        <>
          <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
            {t('change', 'Change')}
          </Button>
          <Unlink ebarimtId={ebarimtId} />
        </>
      )}
    </div>
  );
};
