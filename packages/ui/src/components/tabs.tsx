import React from 'react';
import { Tabs as TabsPrimitive } from '@base-ui/react/tabs';
import { useRender } from '@base-ui/react/use-render';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from 'erxes-ui/lib/utils';

const tabsListVariants = cva('h-auto text-accent-foreground', {
  variants: {
    variant: {
      underline: 'gap-2 rounded-none border-b border-border bg-transparent px-0 py-1',
      segment: 'w-fit gap-1 rounded-lg bg-muted p-1',
      // Underline tabs set in a bar that draws the rule; the active line lands on it.
      flush: 'flex items-stretch gap-1 rounded-none bg-transparent p-0',
      vertical: 'flex flex-col items-stretch gap-1 rounded-none bg-transparent p-0',
    },
  },
  defaultVariants: {
    variant: 'underline',
  },
});

const tabsTriggerVariants = cva(
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-sm px-3 py-1.5 font-medium ring-offset-background transition-all motion-reduce:transition-none focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:shrink-0 [&_svg:not([class*=size-])]:size-4',
  {
    variants: {
      variant: {
        underline:
          'relative after:absolute after:inset-x-0 after:bottom-0 after:-mb-1 after:h-0.5 hover:bg-accent data-active:bg-transparent data-active:shadow-none data-active:after:bg-primary data-active:hover:bg-accent data-active:text-primary-text',
        segment:
          'gap-2 rounded-md text-muted-foreground hover:bg-accent data-active:bg-background data-active:text-foreground data-active:shadow-sm data-active:hover:bg-background',
        flush:
          'relative rounded-none after:absolute after:inset-x-0 after:bottom-0 after:-mb-px after:h-0.5 hover:bg-accent data-active:bg-transparent data-active:shadow-none data-active:after:bg-primary data-active:hover:bg-accent data-active:text-primary-text',
        vertical:
          'h-9 justify-start gap-2.5 rounded-md px-2.5 hover:bg-accent data-active:bg-primary/10 data-active:text-primary-text data-active:hover:bg-primary/10',
        // An underline tab that holds its own close button (3.x's voucher journals): compact,
        // capitalised, bold while open. It renders as a `div` (`render={<div />}`) around the button.
        closable:
          'relative h-8 gap-2 py-1 pr-1 capitalize after:absolute after:inset-x-0 after:bottom-0 after:-mb-1 after:h-0.5 hover:bg-accent data-active:bg-transparent data-active:font-bold data-active:shadow-none data-active:after:bg-primary data-active:hover:bg-accent data-active:text-primary-text',
      },
      size: {
        default: 'text-sm',
        sm: 'text-xs',
      },
    },
    defaultVariants: {
      variant: 'underline',
      size: 'default',
    },
  },
);

const tabsContentVariants = cva('focus-visible:outline-hidden', {
  variants: {
    variant: {
      default: '',
      // A panel kept beside the others as its own column (below them on small screens).
      aside: 'border-b bg-background md:border-b-0 md:border-r',
    },
    // A quick fade when the panel shows.
    fade: {
      true: 'not-data-hidden:animate-in not-data-hidden:fade-in-0 not-data-hidden:duration-150 motion-reduce:animate-none',
    },
  },
  defaultVariants: {
    variant: 'default',
  },
});

/**
 * A tab in a strip that isn't a Tabs list: links, menu triggers or draggable tabs, which own
 * their own semantics. `pill` fills the open tab; `raised` lifts it onto the background, as the
 * app tabs in the top bar do.
 */
const tabButtonVariants = cva(
  'flex h-7 shrink-0 items-center gap-1.5 rounded-md text-sm text-muted-foreground hover:text-foreground [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        pill: 'px-2 transition-colors outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring/50 data-popup-open:bg-accent/60 [&_svg]:size-4',
        raised:
          'cursor-default select-none border border-transparent pl-2.5 pr-1 font-medium transition hover:bg-accent/70 [&_svg:not([class*=size-])]:size-4',
      },
      size: { default: '', sm: 'text-xs' },
      active: { true: 'text-foreground' },
      /** Lifted while it is dragged to a new place. */
      dragging: { true: 'z-10 opacity-60' },
      /** Holds its own button and a menu button, side by side. */
      split: { true: 'gap-0' },
    },
    compoundVariants: [
      { variant: 'pill', active: true, className: 'bg-accent font-medium hover:bg-accent' },
      {
        variant: 'raised',
        active: true,
        className: 'border-border bg-background shadow-xs hover:bg-background',
      },
    ],
    defaultVariants: { variant: 'pill' },
  },
);

/**
 * A tab-looking button for a strip that isn't a `Tabs` list.
 * `render` swaps the element, as menu triggers do.
 */
export const TabButton = ({
  render,
  variant,
  size,
  active,
  dragging,
  split,
  className,
  ...props
}: useRender.ComponentProps<'button'> & VariantProps<typeof tabButtonVariants>) =>
  useRender({
    defaultTagName: 'button',
    render,
    props: {
      ...props,
      className: cn(tabButtonVariants({ variant, size, active, dragging, split }), className),
    },
  });

type TTabsVariant = VariantProps<typeof tabsListVariants>['variant'];

const TabsVariantContext = React.createContext<TTabsVariant>('underline');

/** Typed over the tab values, so a change handler gets the caller's value type back. */
const TabsRoot = <Value extends string>(
  props: Omit<TabsPrimitive.Root.Props, 'value' | 'defaultValue' | 'onValueChange'> & {
    value?: Value;
    defaultValue?: Value;
    onValueChange?: (value: Value, eventDetails: TabsPrimitive.Root.ChangeEventDetails) => void;
  },
) => <TabsPrimitive.Root {...props} />;

/** Arrow keys select the tab they land on, as under Radix. */
const TabsList = ({
  className,
  variant,
  activateOnFocus = true,
  ...props
}: TabsPrimitive.List.Props & VariantProps<typeof tabsListVariants>) => (
  <TabsVariantContext value={variant ?? 'underline'}>
    <TabsPrimitive.List
      activateOnFocus={activateOnFocus}
      className={cn(tabsListVariants({ variant }), className)}
      {...props}
    />
  </TabsVariantContext>
);

const TabsTrigger = ({
  className,
  variant,
  size,
  ...props
}: TabsPrimitive.Tab.Props & VariantProps<typeof tabsTriggerVariants>) => {
  const listVariant = React.use(TabsVariantContext);

  return (
    <TabsPrimitive.Tab
      className={cn(tabsTriggerVariants({ variant: variant ?? listVariant, size }), className)}
      {...props}
    />
  );
};

/** An inactive panel carries data-hidden; one kept mounted also gets the hidden attribute. */
const TabsContent = ({
  className,
  variant,
  fade,
  ...props
}: TabsPrimitive.Panel.Props & VariantProps<typeof tabsContentVariants>) => (
  <TabsPrimitive.Panel
    className={cn(tabsContentVariants({ variant, fade }), className)}
    {...props}
  />
);

/**
 * Tabs that switch between panels of one view.
 * Separate lists under one sidebar item are separate routes, not tabs.
 */
export const Tabs = Object.assign(TabsRoot, {
  List: TabsList,
  Trigger: TabsTrigger,
  Content: TabsContent,
});
