import type { Product } from '@erxes/core-contract';
import { contactSearchQueries } from '@erxes/core-contract/client';
import { IconBarcode, IconBuilding, IconX } from '@tabler/icons-react';
import {
  Button,
  Input,
  PanelField,
  PanelFieldTrigger,
  PopoverScoped,
  RecordTableInlineCell,
  SelectCompany,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useEmptyText } from '~/modules/side-panel/details/ContactDetailFields';
import { PRODUCT_PANEL_SCOPE } from './ProductPanelFields';
import { useProductEdit } from './useProductEdit';

/** A small button that takes one item out of a list. */
export const RemoveButton = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <Button
    type="button"
    variant="ghost"
    size="icon"
    className="ml-auto size-6 shrink-0"
    aria-label={label}
    onClick={onClick}
  >
    <IconX className="size-3.5" />
  </Button>
);

/**
 * The product's barcodes: the first in the cell, `+2` for the rest. The popover lists them,
 * each with a remove button, and takes a new one on Enter.
 */
export const ProductBarcodesRow = ({ product }: { product: Product }) => {
  const { t } = useTranslation('product');
  const edit = useProductEdit();
  const empty = useEmptyText();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [first, ...rest] = product.barcodes;

  const save = (barcodes: string[]) => edit.mutate({ id: product.id, barcodes });

  const add = () => {
    const next = draft.trim();

    if (!next) return;

    if (!product.barcodes.includes(next)) save([...product.barcodes, next]);

    setDraft('');
  };

  return (
    <PanelField icon={IconBarcode} label={t('fields.barcodes', 'Barcodes')}>
      <PopoverScoped
        scope={`${PRODUCT_PANEL_SCOPE}.${product.id}.barcodes`}
        open={open}
        onOpenChange={setOpen}
      >
        <PanelFieldTrigger>
          {first ? (
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="truncate font-mono">{first}</span>
              {rest.length > 0 && (
                <span className="shrink-0 text-xs text-muted-foreground">+{rest.length}</span>
              )}
            </span>
          ) : (
            <span className="text-muted-foreground">{empty}</span>
          )}
        </PanelFieldTrigger>
        <RecordTableInlineCell.Content className="w-64">
          <div className="flex flex-col gap-1 p-1">
            {product.barcodes.map((barcode) => (
              <div key={barcode} className="flex h-7 items-center gap-1 pl-2 text-sm">
                <span className="truncate font-mono">{barcode}</span>
                <RemoveButton
                  label={t('barcodes.remove', 'Remove {{barcode}}', { barcode })}
                  onClick={() => save(product.barcodes.filter((item) => item !== barcode))}
                />
              </div>
            ))}
            <Input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                add();
              }}
              onBlur={add}
              maxLength={100}
              placeholder={t('barcodes.add', 'Add a barcode, then Enter')}
              variant="bordered"
              text="sm"
              className="h-7"
            />
          </div>
        </RecordTableInlineCell.Content>
      </PopoverScoped>
    </PanelField>
  );
};

/** The company that supplies the product, picked from the organisation's companies. */
export const ProductVendorRow = ({ product }: { product: Product }) => {
  const { t } = useTranslation('product');
  const edit = useProductEdit();

  return (
    <PanelField icon={IconBuilding} label={t('fields.vendor', 'Vendor')}>
      <SelectCompany.InlineCell
        contacts={contactSearchQueries}
        scope={`${PRODUCT_PANEL_SCOPE}.${product.id}.vendor`}
        value={product.vendorId}
        placeholder={t('form.choose-vendor', 'Choose a company')}
        onValueChange={(value) => {
          const vendorId = typeof value === 'string' && value ? value : null;

          if (vendorId !== product.vendorId) edit.mutate({ id: product.id, vendorId });
        }}
      />
    </PanelField>
  );
};
