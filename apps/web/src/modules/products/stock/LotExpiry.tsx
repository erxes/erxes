import { Badge, useFormat } from 'erxes-ui';
import { useStockT } from './i18n';
import { isExpired, useOrgToday } from './useStock';

/**
 * A lot's expiry: its day, or Expired once that day has passed. Nothing for a lot without one.
 * `plain` drops the word "Expires" where a column header already says it.
 */
export const LotExpiry = ({ expiresOn, plain }: { expiresOn: string | null; plain?: boolean }) => {
  const t = useStockT();
  const fmt = useFormat();
  const today = useOrgToday();

  if (!expiresOn) return null;

  if (isExpired(expiresOn, today)) {
    return (
      <Badge variant="destructive" size="sm">
        {t('lot.expired')} · {fmt.date(expiresOn)}
      </Badge>
    );
  }

  const day = fmt.date(expiresOn);

  return (
    <span className="text-muted-foreground">{plain ? day : t('lot.expires', { date: day })}</span>
  );
};
