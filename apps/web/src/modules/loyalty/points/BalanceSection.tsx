import type { LoyaltyBalance, LoyaltyProgram } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { tiersByThreshold } from '@erxes/core-contract/loyaltyRules';
import {
  IconCoins,
  IconHourglass,
  IconPlusMinus,
  IconStairsUp,
  IconTrendingUp,
} from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import {
  Button,
  cn,
  Combobox,
  Command,
  PanelField,
  PanelFieldTrigger,
  PanelSection,
  PopoverScoped,
  RecordTableInlineCell,
  useFormat,
  useMoney,
  useToast,
} from 'erxes-ui';
import { type ReactNode, useState } from 'react';
import { inZone } from '~/lib/timeZones';
import { useSession } from '~/modules/auth/session';
import { useLoyaltyT } from '../i18n';
import {
  type LoyaltyOwner,
  refusalOf,
  useLedgerRefresh,
  useLoyaltyAccess,
  usePoints,
  useSheetRun,
} from '../useLoyalty';
import { AdjustSheet } from './AdjustSheet';

/** A row's value as text; `negative` for points below zero. */
const Value = ({ children, negative }: { children: ReactNode; negative?: boolean }) => (
  <span className={cn('truncate px-2 text-sm', negative && 'text-destructive-text')}>
    {children}
  </span>
);

/** The points, and what they are worth in the organisation's currency. */
const BalanceValue = ({ points, pointValue }: { points: number; pointValue: number }) => {
  const t = useLoyaltyT();
  const pointsText = usePoints();
  const money = useMoney();
  const { currency } = useSession().organization;

  return (
    <Value negative={points < 0}>
      {pointsText(points)}
      {points > 0 && ` · ${t('tab.worth', { money: money(points * pointValue, currency) })}`}
    </Value>
  );
};

/** The next points to expire and the day they do, in the organisation's time zone. */
const ExpiryValue = ({ next }: { next: LoyaltyBalance['nextExpiry'] }) => {
  const t = useLoyaltyT();
  const points = usePoints();
  const fmt = useFormat();
  const { timezone } = useSession().organization;

  if (!next) return <Value>{t('tab.nothing-expires')}</Value>;

  return (
    <Value>
      {t('tab.expires-on', {
        points: points(next.points),
        date: fmt.date(inZone(next.at, timezone)),
      })}
    </Value>
  );
};

/** Sets the owner's tier, saying what it did or why it couldn't. */
const useSetTier = () => {
  const t = useLoyaltyT();
  const refresh = useLedgerRefresh();
  const { toast } = useToast();

  return useMutation(
    orpc.loyalty.setTier.mutationOptions({
      onSuccess: () => {
        refresh();
        toast({ title: t('tab.tier-set') });
      },
      onError: (error) => {
        refresh();
        toast({
          variant: 'destructive',
          title: t('tab.tier-failed'),
          description: refusalOf(error, t),
        });
      },
    }),
  );
};

/**
 * The owner's tier; a member with loyalty.adjust picks it in a programme whose tiers members
 * and plugins set, as core's fields edit in place.
 */
const TierField = ({
  owner,
  balance,
  program,
}: {
  owner: LoyaltyOwner;
  balance: LoyaltyBalance;
  program: LoyaltyProgram;
}) => {
  const t = useLoyaltyT();
  const { adjust } = useLoyaltyAccess();
  const setTier = useSetTier();
  const [open, setOpen] = useState(false);
  const label = program.tiers.find((tier) => tier.key === balance.tier)?.name ?? t('tab.no-tier');

  if (!adjust || tiersByThreshold(program.tiers)) return <Value>{label}</Value>;

  const pick = (tier: string | null) => {
    setOpen(false);

    if (tier !== balance.tier) setTier.mutate({ ...owner, programId: program.id, tier });
  };

  return (
    <PopoverScoped scope={`loyalty-tier.${program.id}`} open={open} onOpenChange={setOpen}>
      <PanelFieldTrigger disabled={setTier.isPending}>{label}</PanelFieldTrigger>
      <RecordTableInlineCell.Content>
        <Command>
          <Command.List>
            {[{ key: null, name: t('tab.no-tier') }, ...program.tiers].map((tier) => (
              <Command.Item
                key={tier.key ?? ''}
                value={tier.key ?? ''}
                onSelect={() => pick(tier.key)}
              >
                {tier.name}
                <Combobox.Check checked={tier.key === balance.tier} />
              </Command.Item>
            ))}
          </Command.List>
        </Command>
      </RecordTableInlineCell.Content>
    </PopoverScoped>
  );
};

/** Opens the sheet that gives or takes points, a fresh one each time. */
const AdjustPoints = ({
  owner,
  balance,
  program,
}: {
  owner: LoyaltyOwner;
  balance: LoyaltyBalance;
  program: LoyaltyProgram;
}) => {
  const t = useLoyaltyT();
  const sheet = useSheetRun();

  return (
    <div className="py-1">
      <Button variant="outline" size="sm" onClick={sheet.show}>
        <IconPlusMinus />
        {t('tab.adjust')}
      </Button>
      {sheet.key && (
        <AdjustSheet
          key={sheet.key}
          dedupeKey={sheet.key}
          owner={owner}
          balance={balance}
          program={program}
          open={sheet.open}
          onOpenChange={sheet.onOpenChange}
        />
      )}
    </div>
  );
};

/**
 * The owner's points in one programme: the balance and its worth, the tier, what expires next
 * and all they earned; adjusting them for a member with loyalty.adjust.
 */
export const BalanceSection = ({
  owner,
  balance,
  program,
}: {
  owner: LoyaltyOwner;
  balance: LoyaltyBalance;
  program: LoyaltyProgram;
}) => {
  const t = useLoyaltyT();
  const points = usePoints();
  const { adjust } = useLoyaltyAccess();

  return (
    <PanelSection title={program.name}>
      <PanelField icon={IconCoins} label={t('tab.balance')}>
        <BalanceValue points={balance.balance} pointValue={program.pointValue} />
      </PanelField>
      {balance.balance < 0 && (
        <p className="px-1 text-xs text-muted-foreground">{t('tab.below-zero')}</p>
      )}
      {program.tiers.length > 0 && (
        <PanelField icon={IconStairsUp} label={t('tab.tier')}>
          <TierField owner={owner} balance={balance} program={program} />
        </PanelField>
      )}
      {(program.expiryMonths !== null || balance.nextExpiry) && (
        <PanelField icon={IconHourglass} label={t('tab.next-expiry')}>
          <ExpiryValue next={balance.nextExpiry} />
        </PanelField>
      )}
      <PanelField icon={IconTrendingUp} label={t('tab.earned')}>
        <Value>{points(balance.earnedLifetime)}</Value>
      </PanelField>
      {adjust && <AdjustPoints owner={owner} balance={balance} program={program} />}
    </PanelSection>
  );
};
