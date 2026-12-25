import { IconCheck, IconPaint } from '@tabler/icons-react';
import type { Command } from '@tiptap/pm/state';
import { Button, IconTip, Popover, ToggleGroup } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BACKGROUND_SCOPES, type BackgroundScope, setBackground } from './emailTable';

/** Pale enough that an email's dark text stays readable on them. */
const BACKGROUNDS = [
  '#f9fafb',
  '#f3f4f6',
  '#e5e7eb',
  '#fef2f2',
  '#fff7ed',
  '#fefce8',
  '#f0fdf4',
  '#eff6ff',
  '#eef2ff',
  '#faf5ff',
];

/** The background of the cell the cursor is in, its row, its column or the whole table. */
export const TableBackground = ({
  value,
  run,
}: {
  value: string;
  run: (command: Command) => void;
}) => {
  const { t } = useTranslation('broadcasts', { keyPrefix: 'table' });
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<BackgroundScope>('cell');

  const label = t('background', 'Background color');

  const names = {
    cell: t('scope.cell', 'Cell'),
    row: t('scope.row', 'Row'),
    column: t('scope.column', 'Column'),
    table: t('scope.table', 'Table'),
  };

  const apply = (color: string | null) => {
    run(setBackground(color, scope));
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <IconTip label={label}>
        <Popover.Trigger render={<Button variant="ghost" size="icon" aria-label={label} />}>
          <IconPaint />
        </Popover.Trigger>
      </IconTip>
      <Popover.Content variant="compact" side="top" className="w-64">
        <div className="flex flex-col gap-2">
          <ToggleGroup
            variant="outline"
            size="sm"
            value={[scope]}
            onValueChange={([next]) => next && setScope(next)}
            aria-label={t('scope.label', 'Paint')}
          >
            {BACKGROUND_SCOPES.map((option) => (
              <ToggleGroup.Item key={option} value={option} className="flex-1">
                {names[option]}
              </ToggleGroup.Item>
            ))}
          </ToggleGroup>
          <div className="grid grid-cols-5 gap-1">
            {BACKGROUNDS.map((color) => (
              <button
                key={color}
                type="button"
                aria-label={color}
                aria-pressed={value === color}
                className="flex aspect-3/2 cursor-pointer items-center justify-center rounded border bg-(--swatch) text-black outline-hidden transition-transform hover:scale-105 focus-visible:shadow-focus"
                style={{ '--swatch': color }}
                onClick={() => apply(color)}
              >
                {value === color && <IconCheck className="size-4" />}
              </button>
            ))}
          </div>
          <Button variant="secondary" size="sm" className="w-full" onClick={() => apply(null)}>
            {t('no-color', 'No color')}
          </Button>
        </div>
      </Popover.Content>
    </Popover>
  );
};
