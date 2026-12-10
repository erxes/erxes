import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Form, Input, useToast } from 'erxes-ui';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { ONBOARDING_NS } from '../i18n';
import { Appear, EASE_OUT_QUAD } from './Appear';
import { SaveButton } from './SaveButton';

const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,200}$/;

const getPasswordSchema = (t: (key: string) => string) =>
  z
    .object({ password: z.string().regex(PASSWORD_RULE, t('password-rule')), confirm: z.string() })
    .refine((values) => values.confirm === values.password, {
      error: t('password-mismatch'),
      path: ['confirm'],
    });

type PasswordValues = z.infer<ReturnType<typeof getPasswordSchema>>;

const PasswordField = ({
  name,
  label,
  hint,
}: {
  name: keyof PasswordValues;
  label: string;
  hint?: string;
}) => (
  <Form.Field
    name={name}
    render={({ field, fieldState }) => (
      <Form.Item>
        <Form.Label required>{label}</Form.Label>
        <Form.Control>
          <Input {...field} type="password" autoComplete="new-password" />
        </Form.Control>
        {hint && !fieldState.error && <Form.Description>{hint}</Form.Description>}
        <Form.Message />
      </Form.Item>
    )}
  />
);

export const PasswordSection = ({ onContinue }: { onContinue: () => void }) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const { toast } = useToast();
  const client = useQueryClient();

  const form = useForm<PasswordValues>({
    resolver: zodResolver(getPasswordSchema(t)),
    defaultValues: { password: '', confirm: '' },
  });

  const save = useMutation(
    orpc.auth.changePassword.mutationOptions({
      onError: (error) =>
        toast({
          title: t('password-failed'),
          description: messageOf(error),
          variant: 'destructive',
        }),
    }),
  );

  const markSaved = async (memberId: string | undefined) => {
    await client.cancelQueries({ queryKey: orpc.auth.me.queryKey() });
    client.setQueryData(orpc.auth.me.queryKey(), (current) =>
      current && current.user.id === memberId ? { ...current, hasPassword: true } : current,
    );
    onContinue();
  };

  const submit = (newPassword: string) => {
    const memberId = client.getQueryData(orpc.auth.me.queryKey())?.user.id;

    save.mutate(
      { newPassword },
      {
        onSuccess: () => void markSaved(memberId),
      },
    );
  };

  return (
    <Appear y={50} duration={600} easing={EASE_OUT_QUAD} className="grid gap-5">
      <Appear y={20} duration={500} delay={200} className="flex flex-col gap-2 text-center mb-2">
        <h1 className="text-2xl leading-tight font-semibold tracking-tight text-balance">
          {t('password-title')}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t('password-description', { host: window.location.host })}
        </p>
      </Appear>
      <Appear y={20} duration={400} delay={300}>
        <Form {...form}>
          <form
            noValidate
            onSubmit={(event) => void form.handleSubmit(({ password }) => submit(password))(event)}
            className="grid gap-3"
          >
            <PasswordField name="password" label={t('password')} hint={t('password-hint')} />
            <PasswordField name="confirm" label={t('confirm-password')} />
            <div className="mt-5 flex justify-center">
              <SaveButton saving={save.isPending} />
            </div>
          </form>
        </Form>
      </Appear>
    </Appear>
  );
};
