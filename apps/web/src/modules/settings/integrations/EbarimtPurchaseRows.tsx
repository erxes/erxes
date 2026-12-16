import type { EbarimtPurchase } from '@erxes/core-contract';
import { IconReceipt } from '@tabler/icons-react';
import { Empty, Table, useFormat, useMoney } from 'erxes-ui';
import { useTranslation } from 'react-i18next';

const TUGRIK = 'MNT';

/** No purchase for the days and search: fetch them first. */
export const NoPurchases = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.ebarimt.purchases' });

  return (
    <Empty>
      <Empty.Header>
        <Empty.Media variant="icon">
          <IconReceipt />
        </Empty.Media>
        <Empty.Title>{t('empty', 'No purchases for these days')}</Empty.Title>
        <Empty.Description>
          {t(
            'empty-description',
            'Fetch them from eBarimt to see the bills sellers issued to the company.',
          )}
        </Empty.Description>
      </Empty.Header>
    </Empty>
  );
};

/** The purchases as a table: when, from whom, the bill, and its taxes and total in tögrög. */
export const PurchaseRows = ({ rows }: { rows: EbarimtPurchase[] }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.ebarimt.purchases' });
  const fmt = useFormat();
  const money = useMoney();

  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table>
        <Table.Header>
          <Table.Row>
            <Table.Head className="w-48">{t('date', 'Date')}</Table.Head>
            <Table.Head className="w-52">{t('seller', 'Seller')}</Table.Head>
            <Table.Head className="w-28">{t('seller-reg-no', 'Seller number')}</Table.Head>
            <Table.Head className="w-72">{t('bill', 'Bill (ДДТД)')}</Table.Head>
            <Table.Head className="w-40">{t('type', 'Type')}</Table.Head>
            <Table.Head className="w-32 text-right">{t('vat', 'VAT')}</Table.Head>
            <Table.Head className="w-28 text-right">{t('city-tax', 'City tax')}</Table.Head>
            <Table.Head className="w-36 text-right">{t('total', 'Total')}</Table.Head>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {rows.map((row) => (
            <Table.Row key={row.id}>
              <Table.Cell inset="sm">{fmt.dateTime(row.billDate)}</Table.Cell>
              <Table.Cell inset="sm" title={row.sellerName}>
                <span className="block truncate">{row.sellerName}</span>
              </Table.Cell>
              <Table.Cell inset="sm" tone="muted" numeric>
                {row.sellerRegNo}
              </Table.Cell>
              <Table.Cell inset="sm" text="sm" numeric>
                {row.billId}
              </Table.Cell>
              <Table.Cell inset="sm" text="sm">
                {row.receiptType}
              </Table.Cell>
              <Table.Cell inset="sm" numeric className="text-right">
                {money(row.totalVat, TUGRIK)}
              </Table.Cell>
              <Table.Cell inset="sm" numeric className="text-right">
                {money(row.totalCityTax, TUGRIK)}
              </Table.Cell>
              <Table.Cell inset="sm" numeric className="text-right">
                {money(row.totalAmount, TUGRIK)}
              </Table.Cell>
            </Table.Row>
          ))}
        </Table.Body>
      </Table>
    </div>
  );
};
