import type { LoyaltyProgram } from '@erxes/core-contract';
import { isApiError, messageOf, orpc } from '@erxes/core-contract/client';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { Form, useFormat, useToast } from 'erxes-ui';
import { type FieldPath, type UseFormReturn, useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { useSession } from '~/modules/auth/session';
import { useLoyaltyT } from '../i18n';
import { useProgramSaved } from '../useLoyalty';
import { changesOf, draftOf, inputOf, type ProgramDraft } from './programDraft';
import { ExpirySection, GeneralSection } from './ProgramFields';
import { programRules } from './programRules';
import { TiersSection } from './TiersSection';

type Field = FieldPath<ProgramDraft>;

/** The settings the API names by the same path as the form's fields. */
const SAME_NAME = [
  'name',
  'pointValue',
  'plugins',
  'expiryMonths',
  'tierWindowMonths',
] as const satisfies Field[];

/** The form's field for a path the API refused, or null when no one field is at fault. */
const fieldOf = (path: (string | number)[]): Field | null => {
  const [head, index, part] = path;

  // Keys are made from names, so a key another tier has is a name another tier has.
  if (head === 'tiers' && typeof index === 'number' && (part === 'name' || part === 'key')) {
    return `tiers.${index}.name`;
  }

  if (head === 'tiers' && typeof index === 'number' && part === 'minPoints') {
    return `tiers.${index}.minPoints`;
  }

  if (head === 'tiers') return 'tiers';

  return SAME_NAME.find((name) => name === head) ?? null;
};

/** Puts a refused save's messages on the fields to fix; whether any found its field. */
const showOnFields = (error: unknown, form: UseFormReturn<ProgramDraft>) => {
  const issues = isApiError(error, 'INVALID_INPUT') ? error.data.issues : [];

  return issues.reduce((shown, issue) => {
    const field = fieldOf(issue.path);

    if (field) form.setError(field, { message: issue.message }, { shouldFocus: !shown });

    return shown || field !== null;
  }, false);
};

/** Adds the programme, or saves what changed; a refusal lands on its field. */
const useSaveProgram = (form: UseFormReturn<ProgramDraft>) => {
  const t = useLoyaltyT();
  const navigate = useNavigate();
  const saved = useProgramSaved();
  const { toast } = useToast();

  const onError = (error: unknown) =>
    toast({
      variant: 'destructive',
      title: t('program.save-failed'),
      description: showOnFields(error, form) ? undefined : messageOf(error),
    });

  const create = useMutation(
    orpc.loyaltyPrograms.create.mutationOptions({
      onSuccess: (program) => {
        saved(program);
        toast({ title: t('program.created') });
        void navigate(paths.settings.loyaltyProgramOf(program.id), { replace: true });
      },
      onError,
    }),
  );

  const update = useMutation(
    orpc.loyaltyPrograms.update.mutationOptions({
      onSuccess: (program) => {
        saved(program);
        toast({ title: t('program.saved') });
      },
      onError,
    }),
  );

  return { create, update, saving: create.isPending || update.isPending };
};

/**
 * A programme's settings, or a new one's: one form in cards, saved together. Read only for a
 * member without loyalty.manage and for an archived programme.
 */
export const ProgramForm = ({
  program,
  readOnly,
}: {
  program?: LoyaltyProgram;
  readOnly: boolean;
}) => {
  const t = useLoyaltyT();
  const fmt = useFormat();
  const { currency } = useSession().organization;
  const defaults = draftOf(program, currency);

  const form = useForm<ProgramDraft>({
    defaultValues: defaults,
    disabled: readOnly,
    resolver: zodResolver(programRules({ t, currency, number: (value) => fmt.number(value) })),
  });

  const { create, update, saving } = useSaveProgram(form);

  const submit = form.handleSubmit((draft) => {
    if (!program) {
      create.mutate(inputOf(draft, currency));

      return;
    }

    const changes = changesOf(defaults, draft, currency);

    // Typed back to what it was: nothing to save.
    if (!Object.keys(changes).length) {
      form.reset(draft);

      return;
    }

    update.mutate({ id: program.id, ...changes });
  });

  return (
    <Form {...form}>
      <form className="flex flex-col gap-4" noValidate onSubmit={(event) => void submit(event)}>
        <fieldset disabled={readOnly} className="contents">
          <GeneralSection currency={currency} />
          <ExpirySection />
          <TiersSection />
        </fieldset>
        {!readOnly && (
          <Form.SaveBar
            saving={saving}
            saveLabel={program ? t('program.save') : t('program.create')}
          />
        )}
      </form>
    </Form>
  );
};
