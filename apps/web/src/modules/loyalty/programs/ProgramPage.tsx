import type { LoyaltyProgram } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconArchive, IconAward, IconAwardOff, IconInfoCircle } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import {
  Alert,
  AppBreadcrumb,
  PageContainer,
  PageHeader,
  ScrollArea,
  useFormat,
  useToast,
} from 'erxes-ui';
import { Navigate, useParams } from 'react-router-dom';
import { QueryState } from '~/components/QueryState';
import { paths } from '~/lib/paths';
import { DangerSection } from '~/modules/settings/integrations/DangerSection';
import { useLoyaltyT } from '../i18n';
import { LoyaltyEmpty } from '../LoyaltyEmpty';
import { useLoyaltyAccess, useProgramSaved, usePrograms } from '../useLoyalty';
import { ProgramForm } from './ProgramForm';

/** Archives the programme, once the member confirms what that stops. */
const ArchiveProgram = ({ program }: { program: LoyaltyProgram }) => {
  const t = useLoyaltyT();
  const saved = useProgramSaved();
  const { toast } = useToast();

  const archive = useMutation(
    orpc.loyaltyPrograms.archive.mutationOptions({
      onSuccess: (archived) => {
        saved(archived);
        toast({ title: t('program.archive-done') });
      },
      onError: (error) =>
        toast({
          variant: 'destructive',
          title: t('program.archive-failed'),
          description: messageOf(error),
        }),
    }),
  );

  return (
    <DangerSection
      title={t('program.archive-title')}
      description={t('program.archive-description')}
      confirmMessage={t('program.archive-confirm', { name: program.name })}
      confirmDescription={t('program.archive-description')}
      label={t('program.archive')}
      pending={archive.isPending}
      onConfirm={() => archive.mutate({ id: program.id })}
    />
  );
};

/** Why the form can't be changed: an archived programme, or a member who can only look. */
const ReadOnlyNote = ({ program, manage }: { program?: LoyaltyProgram; manage: boolean }) => {
  const t = useLoyaltyT();
  const fmt = useFormat();

  if (program?.archivedAt) {
    return (
      <Alert>
        <IconArchive />
        <Alert.Description>
          {t('program.archived-note', { date: fmt.date(program.archivedAt) })}
        </Alert.Description>
      </Alert>
    );
  }

  if (manage) return null;

  return (
    <Alert>
      <IconInfoCircle />
      <Alert.Description>{t('program.read-only')}</Alert.Description>
    </Alert>
  );
};

const ProgramBody = ({ program, manage }: { program?: LoyaltyProgram; manage: boolean }) => {
  const readOnly = !manage || Boolean(program?.archivedAt);

  return (
    <>
      <ReadOnlyNote program={program} manage={manage} />
      <ProgramForm key={program?.updatedAt ?? 'new'} program={program} readOnly={readOnly} />
      {program && !readOnly && <ArchiveProgram program={program} />}
    </>
  );
};

/**
 * Settings › Loyalty programmes › one programme (`/settings/loyalty-programs/:id`), or a new one
 * (`…/new`): its settings in one form, and archiving it.
 */
export const ProgramPage = () => {
  const t = useLoyaltyT();
  const { id } = useParams();
  const { view, manage } = useLoyaltyAccess();
  const programs = usePrograms();

  if (!view || (!id && !manage)) return <Navigate to={paths.settings.loyaltyPrograms} replace />;

  const found = programs.data?.data.find((program) => program.id === id);

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[
              { label: t('programs.title'), to: paths.settings.loyaltyPrograms, icon: IconAward },
              {
                label: found?.name ?? (id ? '…' : t('program.new')),
                to: id ? paths.settings.loyaltyProgramOf(id) : paths.settings.loyaltyProgramNew,
              },
            ]}
          />
        </PageHeader.Start>
      </PageHeader>
      <ScrollArea className="flex-1">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-6">
          {id ? (
            <QueryState query={programs} className="py-12">
              {({ data }) => {
                const program = data.find((row) => row.id === id);

                return program ? (
                  <ProgramBody program={program} manage={manage} />
                ) : (
                  <LoyaltyEmpty icon={IconAwardOff} title={t('program.not-found')} />
                );
              }}
            </QueryState>
          ) : (
            <ProgramBody manage={manage} />
          )}
        </div>
      </ScrollArea>
    </PageContainer>
  );
};
