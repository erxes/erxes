import type { LoyaltyProgram } from '@erxes/core-contract';
import { IconAward, IconPlus } from '@tabler/icons-react';
import { AppBreadcrumb, Button, PageContainer, PageHeader, RecordTable } from 'erxes-ui';
import { Link, Navigate } from 'react-router-dom';
import { QueryState } from '~/components/QueryState';
import { paths } from '~/lib/paths';
import { useLoyaltyT } from '../i18n';
import { LoyaltyEmpty } from '../LoyaltyEmpty';
import { useLoyaltyAccess, usePrograms } from '../useLoyalty';
import { programColumns } from './programColumns';

/** The page's one action: a new programme, on its own page. */
const AddProgram = () => {
  const t = useLoyaltyT();

  return (
    <Button nativeButton={false} render={<Link to={paths.settings.loyaltyProgramNew} />}>
      <IconPlus />
      {t('programs.add')}
    </Button>
  );
};

/** No programme yet: what one is, and the way to the first for who may add it. */
const NoPrograms = ({ manage }: { manage: boolean }) => {
  const t = useLoyaltyT();

  return (
    <LoyaltyEmpty
      icon={IconAward}
      title={t('programs.empty-title')}
      description={manage ? t('programs.empty-description') : t('programs.empty-ask')}
      action={manage && <AddProgram />}
    />
  );
};

const ProgramsTable = ({ programs }: { programs: LoyaltyProgram[] }) => {
  const t = useLoyaltyT();

  return (
    <RecordTable.Provider
      columns={programColumns(t)}
      data={programs}
      className="m-3"
      tableId="core_loyalty_programs"
    >
      <RecordTable.CursorProvider
        dataLength={programs.length}
        hasNextPage={false}
        hasPreviousPage={false}
      >
        <RecordTable>
          <RecordTable.Header />
          <RecordTable.Body>
            <RecordTable.RowList />
          </RecordTable.Body>
        </RecordTable>
      </RecordTable.CursorProvider>
    </RecordTable.Provider>
  );
};

/**
 * Settings › Loyalty programmes: every programme, archived ones too, oldest first. Members with
 * loyalty.view see them; loyalty.manage adds and changes them.
 */
export const ProgramsPage = () => {
  const t = useLoyaltyT();
  const { view, manage } = useLoyaltyAccess();
  const programs = usePrograms();

  if (!view) return <Navigate to={paths.settings.root} replace />;

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[
              { label: t('programs.title'), to: paths.settings.loyaltyPrograms, icon: IconAward },
            ]}
          />
        </PageHeader.Start>
        <PageHeader.End>{manage && <AddProgram />}</PageHeader.End>
      </PageHeader>
      <QueryState
        query={programs}
        className="py-12"
        isEmpty={({ data }) => !data.length}
        empty={<NoPrograms manage={manage} />}
      >
        {({ data }) => <ProgramsTable programs={data} />}
      </QueryState>
    </PageContainer>
  );
};
