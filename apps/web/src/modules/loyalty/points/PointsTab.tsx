import type { LoyaltyOwnerType } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { IconAward, IconPlus } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Button, ScrollArea } from 'erxes-ui';
import { Link } from 'react-router-dom';
import { QueryState } from '~/components/QueryState';
import { paths } from '~/lib/paths';
import { useLoyaltyT } from '../i18n';
import { LoyaltyEmpty } from '../LoyaltyEmpty';
import { useLoyaltyAccess, usePrograms } from '../useLoyalty';
import { BalanceSection } from './BalanceSection';
import { PointsHistory } from './PointsHistory';

/** No live programme: where one is added, for who may. */
const NoPrograms = () => {
  const t = useLoyaltyT();
  const { manage } = useLoyaltyAccess();

  return (
    <LoyaltyEmpty
      size="sm"
      icon={IconAward}
      title={t('tab.no-programs')}
      description={manage ? t('tab.no-programs-manage') : t('tab.no-programs-ask')}
      action={
        manage && (
          <Button nativeButton={false} render={<Link to={paths.settings.loyaltyProgramNew} />}>
            <IconPlus />
            {t('tab.add-program')}
          </Button>
        )
      }
    />
  );
};

/**
 * A customer's or company's Points tab: their points in each live programme, what they are
 * worth, their tier and what expires next, then every change to them, newest first.
 */
export const PointsTab = ({
  ownerType,
  ownerId,
}: {
  ownerType: LoyaltyOwnerType;
  ownerId: string;
}) => {
  const owner = { ownerType, ownerId };
  const programs = usePrograms();
  const balances = useQuery(orpc.loyalty.balance.queryOptions({ input: owner }));

  return (
    <ScrollArea className="min-h-0 flex-1" fitWidth>
      <QueryState query={programs} className="py-12">
        {({ data: list }) => (
          <QueryState query={balances} className="py-12">
            {({ data }) => (
              <>
                {data.length === 0 && <NoPrograms />}
                {data.map((balance) => {
                  const program = list.find((row) => row.id === balance.programId);

                  return (
                    program && (
                      <BalanceSection
                        key={balance.programId}
                        owner={owner}
                        balance={balance}
                        program={program}
                      />
                    )
                  );
                })}
                <PointsHistory owner={owner} programs={list} quiet={data.length === 0} />
              </>
            )}
          </QueryState>
        )}
      </QueryState>
    </ScrollArea>
  );
};
