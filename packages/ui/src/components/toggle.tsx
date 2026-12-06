import { Toggle as TogglePrimitive } from '@base-ui/react/toggle';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/utils';

export const toggleVariants = cva(
  'inline-flex items-center justify-center rounded text-sm font-medium text-muted-foreground ring-offset-background transition-colors hover:bg-muted focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 data-pressed:bg-border data-pressed:text-foreground [&>svg]:pointer-events-none [&>svg]:size-4 [&>svg]:shrink-0 gap-2',
  {
    variants: {
      variant: {
        default: 'bg-transparent',
        outline: 'shadow-xs bg-background hover:bg-accent',
        pill: 'rounded-full bg-transparent hover:bg-transparent hover:text-foreground data-pressed:bg-background data-pressed:text-foreground data-pressed:shadow-sm',
        chip: 'rounded-full border bg-transparent font-normal hover:bg-accent hover:text-foreground data-pressed:border-primary/40 data-pressed:bg-primary/10 data-pressed:text-primary-text data-pressed:hover:bg-primary/15 [&>svg]:size-3.5',
      },
      size: {
        default: 'h-7 px-3 min-w-10',
        sm: 'h-6 px-3 min-w-9 font-normal text-xs',
        lg: 'h-8 px-5 min-w-11',
        // An icon only, as in a toolbar or a segmented switch.
        icon: 'size-7 min-w-7 px-0',
        'icon-sm': 'size-6 min-w-6 px-0',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

/** A button that stays pressed or not, such as bold in a toolbar. */
export const Toggle = <Value extends string>({
  className,
  variant,
  size,
  ...props
}: TogglePrimitive.Props<Value> & VariantProps<typeof toggleVariants>) => (
  <TogglePrimitive className={cn(toggleVariants({ variant, size, className }))} {...props} />
);
