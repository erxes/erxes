import type { Product } from '@erxes/core-contract';
import { IconPlus, IconRulerMeasure } from '@tabler/icons-react';
import {
  Button,
  IconTip,
  Input,
  PanelField,
  Popover,
  PanelFieldTrigger,
  PopoverScoped,
  RecordTableInlineCell,
  useFormat,
} from 'erxes-ui';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PRODUCT_PANEL_SCOPE } from './ProductPanelFields';
import { RemoveButton } from './ProductPanelBarcodes';
import { useProductEdit } from './useProductEdit';

/** Ratios read with up to 6 decimals: 1/12 is 0.083333. */
const RATIO_DIGITS = { maxDecimals: 6 };

/** A sub unit as typed: how many of the product's unit it holds, and the other way round. */
interface SubUnitDraft {
  /** Keeps the row's inputs while rows above it come and go. */
  key: string;
  unit: string;
  ratio: string;
  inverse: string;
  /** The number typed last: the saved ratio comes from it whole, `1 / 12` not `0.083333`. */
  typed: 'ratio' | 'inverse';
}

/** A ratio as an input holds it: plain digits, up to 6 decimals (1/12 → `0.083333`). */
const plain = (value: number) => String(Number(value.toFixed(6)));

const toNumber = (text: string) => {
  const value = Number(text.replace(',', '.'));

  return Number.isFinite(value) && value > 0 ? value : null;
};

/** One over the typed number, as an input holds it; empty while it is not a number above 0. */
const inverseText = (text: string) => {
  const value = toNumber(text);

  return value === null ? '' : plain(1 / value);
};

const draftOf = (unit = '', ratio?: number): SubUnitDraft => ({
  key: crypto.randomUUID(),
  unit,
  ratio: ratio === undefined ? '' : String(ratio),
  inverse: ratio === undefined ? '' : plain(1 / ratio),
  typed: 'ratio',
});

/** The sub units as typed, or null while one is incomplete, repeats or is the product's own unit. */
const subUnitsOf = (drafts: SubUnitDraft[], own: string) => {
  const seen = new Set([own.trim().toLowerCase()]);
  const units: Product['subUnits'] = [];

  for (const draft of drafts) {
    const unit = draft.unit.trim();
    const inverse = toNumber(draft.inverse);
    const ratio = draft.typed === 'inverse' ? inverse && 1 / inverse : toNumber(draft.ratio);
    const key = unit.toLowerCase();

    if (!unit || !ratio || seen.has(key)) return null;

    seen.add(key);
    units.push({ unit, ratio });
  }

  return units;
};

interface SubUnitRowProps {
  draft: SubUnitDraft;
  own: string;
  onChange: (draft: SubUnitDraft) => void;
  onRemove: () => void;
}

/** One line of a sub unit, `[left] = [number] right`: the left part is one width, so both `=` line up. */
const RatioLine = ({
  left,
  number,
  right,
}: {
  left: ReactNode;
  number: ReactNode;
  right: ReactNode;
}) => (
  <div className="flex items-center gap-1">
    <div className="flex w-24 shrink-0 items-center gap-1 text-muted-foreground">{left}</div>
    <span className="text-muted-foreground">=</span>
    <div className="w-24 shrink-0">{number}</div>
    {right}
  </div>
);

/** One sub unit: `1 [box] = [12] pcs` and below it `1 pcs = [0.083333] box`; either number sets the other. */
const SubUnitEditorRow = ({ draft, own, onChange, onRemove }: SubUnitRowProps) => {
  const { t } = useTranslation('product');
  const unit = draft.unit || '…';

  const numberInput = (side: SubUnitDraft['typed'], label: string, placeholder?: string) => (
    <Input
      value={draft[side]}
      onChange={(event) => {
        const other = inverseText(event.target.value);

        onChange(
          side === 'ratio'
            ? { ...draft, ratio: event.target.value, inverse: other, typed: side }
            : { ...draft, inverse: event.target.value, ratio: other, typed: side },
        );
      }}
      inputMode="decimal"
      placeholder={placeholder}
      aria-label={label}
      variant="bordered"
      text="sm"
      className="h-7"
    />
  );

  return (
    <div className="flex flex-col gap-1 rounded-sm border p-1.5 text-sm">
      <RatioLine
        left={
          <>
            1
            <Input
              value={draft.unit}
              onChange={(event) => onChange({ ...draft, unit: event.target.value })}
              maxLength={20}
              placeholder={t('sub-units.unit', 'box')}
              aria-label={t('sub-units.unit-label', 'Sub unit')}
              variant="bordered"
              text="sm"
              className="h-7"
            />
          </>
        }
        number={numberInput(
          'ratio',
          t('sub-units.ratio', 'How many {{unit}} in one', { unit: own }),
          '12',
        )}
        right={
          <>
            <span className="truncate text-muted-foreground">{own}</span>
            <RemoveButton label={t('sub-units.remove', 'Remove')} onClick={onRemove} />
          </>
        }
      />
      <RatioLine
        left={<span className="truncate">1 {own}</span>}
        number={numberInput(
          'inverse',
          t('sub-units.inverse', 'How many {{unit}} in one {{own}}', { unit, own }),
        )}
        right={<span className="truncate text-muted-foreground">{unit}</span>}
      />
    </div>
  );
};

/** The popover's editor: rows to change, add or remove, saved together. `adding`: a new row to fill. */
const SubUnitsEditor = ({
  product,
  adding = false,
  onDone,
}: {
  product: Product;
  adding?: boolean;
  onDone: () => void;
}) => {
  const { t } = useTranslation('product');
  const edit = useProductEdit(product.id);

  const [drafts, setDrafts] = useState(() => [
    ...product.subUnits.map(({ unit, ratio }) => draftOf(unit, ratio)),
    ...(adding ? [draftOf()] : []),
  ]);

  const subUnits = subUnitsOf(drafts, product.unit);

  return (
    <div className="flex flex-col gap-1.5 p-1.5">
      {drafts.map((draft) => (
        <SubUnitEditorRow
          key={draft.key}
          draft={draft}
          own={product.unit}
          onChange={(next) =>
            setDrafts(drafts.map((item) => (item.key === draft.key ? next : item)))
          }
          onRemove={() => setDrafts(drafts.filter((item) => item.key !== draft.key))}
        />
      ))}
      <div className="flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => setDrafts([...drafts, draftOf()])}
        >
          <IconPlus />
          {t('sub-units.add', 'Add a sub unit')}
        </Button>
        <Button
          type="button"
          size="xs"
          disabled={!subUnits || edit.isPending}
          onClick={() => {
            if (subUnits) edit.mutate({ id: product.id, subUnits }, { onSuccess: onDone });
          }}
        >
          {t('actions.save', 'Save')}
        </Button>
      </div>
    </div>
  );
};

/** The unit's `+`: the editor with a new row under any there are. Once there is one, its own row shows. */
export const AddSubUnitButton = ({ product }: { product: Product }) => {
  const { t } = useTranslation('product');
  const [open, setOpen] = useState(false);

  return (
    <PopoverScoped
      scope={`${PRODUCT_PANEL_SCOPE}.${product.id}.addSubUnit`}
      open={open}
      onOpenChange={setOpen}
    >
      <IconTip label={t('sub-units.add', 'Add a sub unit')}>
        <Popover.Trigger
          render={
            <Button
              variant="ghost"
              size="icon"
              className="size-6 shrink-0"
              aria-label={t('sub-units.add', 'Add a sub unit')}
            />
          }
        >
          <IconPlus className="size-3.5" />
        </Popover.Trigger>
      </IconTip>
      <RecordTableInlineCell.Content className="w-80">
        {open && <SubUnitsEditor product={product} adding onDone={() => setOpen(false)} />}
      </RecordTableInlineCell.Content>
    </PopoverScoped>
  );
};

/** Other units the product is counted in, `1 box = 12 pcs`; no row until there is one. */
export const ProductSubUnitsRow = ({ product }: { product: Product }) => {
  const { t } = useTranslation('product');
  const fmt = useFormat();
  const [open, setOpen] = useState(false);

  if (!product.subUnits.length) return null;

  return (
    <PanelField icon={IconRulerMeasure} label={t('fields.sub-units', 'Sub units')}>
      <PopoverScoped
        scope={`${PRODUCT_PANEL_SCOPE}.${product.id}.subUnits`}
        open={open}
        onOpenChange={setOpen}
      >
        <PanelFieldTrigger>
          <span className="truncate">
            {product.subUnits
              .map(
                ({ unit, ratio }) =>
                  `1 ${unit} = ${fmt.number(ratio, RATIO_DIGITS)} ${product.unit}`,
              )
              .join(', ')}
          </span>
        </PanelFieldTrigger>
        <RecordTableInlineCell.Content className="w-80">
          {open && <SubUnitsEditor product={product} onDone={() => setOpen(false)} />}
        </RecordTableInlineCell.Content>
      </PopoverScoped>
    </PanelField>
  );
};
