import type { Product } from '@erxes/core-contract';
import { Badge, useMoney } from 'erxes-ui';
import { useTranslation } from 'react-i18next';

/** Under a product's name: "Archived" when it is, its price and its code. */
export const ProductPanelSubtitle = ({ product }: { product: Product }) => {
  const { t } = useTranslation('product');
  const money = useMoney();

  return (
    <>
      {product.status === 'archived' && (
        <Badge variant="secondary">{t('status.archived', 'Archived')}</Badge>
      )}
      <span className="font-medium tabular-nums">{money(product.price, product.currency)}</span>
      {product.code && <span className="text-muted-foreground">{product.code}</span>}
    </>
  );
};
