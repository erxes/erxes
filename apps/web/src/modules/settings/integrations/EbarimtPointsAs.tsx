import type { EbarimtSettings } from '@erxes/core-contract';
import { Label } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Segmented } from '~/components/Segmented';

type PointsAs = EbarimtSettings['pointsAs'];

/**
 * How a config puts the part of a sale loyalty points paid on the receipt: as a non-cash payment
 * (the default), or as a discount off the lines before tax; with what the choice does to VAT.
 */
export const EbarimtPointsAs = ({
  value,
  onChange,
}: {
  value: PointsAs;
  onChange: (value: PointsAs) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.ebarimt.points-as' });

  return (
    <div className="space-y-1.5">
      <Label>{t('title', 'Paid with points')}</Label>
      <Segmented
        label={t('title', 'Paid with points')}
        value={value}
        onChange={onChange}
        options={[
          { value: 'payment', label: t('payment', 'As a payment') },
          { value: 'discount', label: t('discount', 'As a discount') },
        ]}
        className="max-w-sm"
      />
      <p className="text-xs text-muted-foreground">
        {value === 'payment'
          ? t(
              'payment-hint',
              'The part paid with loyalty points goes on the receipt as a non-cash payment, so VAT is on the whole sale.',
            )
          : t(
              'discount-hint',
              'The part paid with loyalty points comes off the lines before tax, so VAT is only on what was paid in money.',
            )}
      </p>
    </div>
  );
};
