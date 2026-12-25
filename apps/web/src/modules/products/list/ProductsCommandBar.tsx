import type { Product } from '@erxes/core-contract';
import { IconBarcode } from '@tabler/icons-react';
import { Button, CommandBar, PrintProductLabels, Separator } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSelectedRows } from '~/components/useSelectedRows';

/** Actions on the selected products, at the bottom of the screen. */
export const ProductsCommandBar = ({ rows }: { rows: Product[] }) => {
  const { t } = useTranslation('product');
  const [printing, setPrinting] = useState(false);
  const products = useSelectedRows(rows);

  return (
    <>
      <CommandBar open={products.length > 0 && !printing}>
        <CommandBar.Bar>
          <CommandBar.Value>
            {t('selected', '{{count}} selected', { count: products.length })}
          </CommandBar.Value>
          <Separator.Inline />
          <Button variant="secondary" onClick={() => setPrinting(true)}>
            <IconBarcode />
            {t('actions.print-barcodes', 'Print barcodes')}
          </Button>
        </CommandBar.Bar>
      </CommandBar>
      <PrintProductLabels
        productIds={products.map((product) => product.id)}
        open={printing}
        onOpenChange={setPrinting}
      />
    </>
  );
};
