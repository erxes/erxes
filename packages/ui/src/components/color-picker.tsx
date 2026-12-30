import { IconCheck, IconChevronDown } from '@tabler/icons-react';
import { Combobox } from 'erxes-ui/components/combobox';
import { Popover } from 'erxes-ui/components/popover';
import { inputVariants } from 'erxes-ui/components/input';
import { cn } from 'erxes-ui/lib/utils';
import { PopoverScoped } from 'erxes-ui/modules/hotkey/components/PopoverScoped';
import React, { createContext, useContext, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MaskInput } from './on-demand';

const DEFAULT_COLORS = {
  red: '#dc2626',
  orange: '#f97316',
  amber: '#f59e0b',
  yellow: '#eab308',
  lime: '#84cc16',
  green: '#16a34a',
  emerald: '#059669',
  cyan: '#06b6d4',
  sky: '#0ea5e9',
  blue: '#2563eb',
  indigo: '#4f46e5',
  violet: '#7c3aed',
  purple: '#9333ea',
  fuchsia: '#c026d3',
  pink: '#db2777',
  rose: '#e11d48',
};

interface ColorPickerContextValue {
  value?: string;
  onValueChange?: (value: string) => void;
  colors: Record<string, string>;
}

const ColorPickerContext = createContext<ColorPickerContextValue | null>(null);

const useColorPickerContext = () => {
  const context = useContext(ColorPickerContext);

  if (!context) {
    throw new Error('ColorPicker components must be used within ColorPickerProvider');
  }

  return context;
};

const ColorPickerProvider = ({
  children,
  value,
  onValueChange,
  colors = DEFAULT_COLORS,
  open,
  onOpenChange,
  scope,
}: {
  children: React.ReactNode;
  value?: string;
  onValueChange?: (value: string) => void;
  colors?: Record<string, string>;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  scope?: string;
}) => {
  const picker = useMemo(() => ({ value, onValueChange, colors }), [value, onValueChange, colors]);

  return (
    <ColorPickerContext.Provider value={picker}>
      <PopoverScoped scope={scope} open={open} onOpenChange={onOpenChange}>
        {children}
      </PopoverScoped>
    </ColorPickerContext.Provider>
  );
};

const ColorPickerTrigger = ({
  ref,
  className,
  children,
  ...props
}: React.ComponentProps<typeof Combobox.TriggerBase>) => {
  return (
    <Combobox.TriggerBase
      ref={ref}
      variant="outline"
      className={cn('pl-1 pr-2 h-7', className)}
      {...props}
    >
      {children}
    </Combobox.TriggerBase>
  );
};

/** Hex codes are the same colour in either case. */
const isSameColor = (value: string | undefined, color: string) =>
  value?.toLowerCase() === color.toLowerCase();

const ColorPickerContent = ({ setOpen }: { setOpen?: (open: boolean) => void }) => {
  const { t } = useTranslation('ui', { keyPrefix: 'color' });
  const { value, onValueChange, colors } = useColorPickerContext();

  return (
    <Popover.Content variant="compact" className="w-64" align="start" sideOffset={8}>
      <div className="grid grid-cols-5 gap-1">
        {Object.entries(colors).map(([key, color]) => (
          <button
            key={key}
            type="button"
            aria-label={t(`names.${key}`, key)}
            aria-pressed={isSameColor(value, color)}
            className="aspect-3/2 rounded flex items-center justify-center cursor-pointer bg-(--swatch) hover:scale-105 transition-transform focus-visible:shadow-focus outline-hidden"
            style={{ '--swatch': color }}
            onClick={() => {
              onValueChange?.(color);
              setOpen?.(false);
            }}
          >
            {isSameColor(value, color) && <IconCheck className="h-4 w-4 text-primary-foreground" />}
          </button>
        ))}
        <div className="relative col-span-5">
          <div
            className="absolute size-7 rounded-xs top-0.5 left-0.5 flex items-center justify-center bg-(--swatch) text-primary-foreground"
            style={{ '--swatch': value }}
          >
            <input
              type="color"
              aria-label={t('custom', 'Custom color')}
              value={value || '#000000'}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              onChange={(e) => onValueChange?.(e.target.value)}
            />
            #
          </div>
          <MaskInput
            aria-label={t('hex', 'Hex code')}
            placeholder="5B21B6"
            mask={/^[0-9A-Fa-f]+$/}
            className={cn(inputVariants(), 'pl-9')}
            value={(value || '').replace('#', '')}
            onAccept={(v) => {
              const newValue = '#' + v;

              if (value !== newValue) {
                onValueChange?.(newValue);
              }
            }}
          />
        </div>
      </div>
    </Popover.Content>
  );
};

const ColorPickerRoot = ({
  ref,
  value,
  onValueChange,
  colors,
  scope,
  className,
  ...props
}: Omit<React.ComponentPropsWithoutRef<typeof Combobox.TriggerBase>, 'value'> & {
  value?: string;
  onValueChange?: (value: string) => void;
  colors?: Record<string, string>;
  scope?: string;
} & React.RefAttributes<React.ComponentRef<typeof Combobox.TriggerBase>>) => {
  const [open, setOpen] = useState(false);

  return (
    <ColorPickerProvider
      value={value}
      scope={scope}
      onValueChange={(newValue) => {
        onValueChange?.(newValue);
      }}
      colors={colors}
      open={open}
      onOpenChange={setOpen}
    >
      <ColorPickerTrigger ref={ref} className={className} {...props}>
        <div
          className={cn(
            'h-full w-full rounded shadow-inner',
            value ? 'bg-(--swatch)' : 'bg-primary',
          )}
          style={{ '--swatch': value }}
        />
        <IconChevronDown />
      </ColorPickerTrigger>
      <ColorPickerContent setOpen={setOpen} />
    </ColorPickerProvider>
  );
};

/** A swatch button that opens preset colours and a hex input in a popover. */
export const ColorPicker = Object.assign(ColorPickerRoot, {
  Provider: ColorPickerProvider,
  Trigger: ColorPickerTrigger,
  Content: ColorPickerContent,
});
