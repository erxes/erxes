import type { Product } from '@erxes/core-contract';
import { IconBarcode, IconX } from '@tabler/icons-react';
import {
  Button,
  Input,
  PanelField,
  PanelFieldTrigger,
  PopoverScoped,
  RecordTableInlineCell,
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
  const edit = useProductEdit(product.id);
  const empty = useEmptyText();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  // The list being saved: a barcode scanned before the last save answers builds on it, not on
  // the stored list. Null once the stored list caught up (or a save failed), showing that one.
  const [edited, setEdited] = useState<string[] | null>(null);
  const barcodes = edited ?? product.barcodes;
  const [first, ...rest] = barcodes;

  const save = (next: string[]) => {
    setEdited(next);
    edit.mutate(
      { id: product.id, barcodes: next },
      {
        onSuccess: () => setEdited((current) => (current === next ? null : current)),
        onError: () => setEdited(null),
      },
    );
  };

  const add = () => {
    const next = draft.trim();

    if (!next) return;

    if (!barcodes.includes(next)) save([...barcodes, next]);

    setDraft('');
  };

  return (
    <PanelField icon={IconBarcode} label={t('fields.barcodes', 'Barcodes')} empty={!first}>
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
            {barcodes.map((barcode) => (
              <div key={barcode} className="flex h-7 items-center gap-1 pl-2 text-sm">
                <span className="truncate font-mono">{barcode}</span>
                <RemoveButton
                  label={t('barcodes.remove', 'Remove {{barcode}}', { barcode })}
                  onClick={() => save(barcodes.filter((item) => item !== barcode))}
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
