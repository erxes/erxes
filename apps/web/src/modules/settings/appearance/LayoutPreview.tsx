import type { Appearance } from '@erxes/core-contract/authAppearance';
import { cn } from 'erxes-ui';
import { frameFillVars, resolveFrameStyle } from '~/modules/appearance/frames';

const ITEMS = [0, 1, 2];

/** A thumbnail of the shell: the tab bar or rail, and the app, drawn with the member's frame. */
export const LayoutPreview = ({
  layout,
  appearance,
}: {
  layout: Appearance['layout'];
  appearance: Appearance;
}) => {
  const framed = layout !== 'default';
  const atEnd = framed && appearance.navPosition === 'end';
  const rail = layout === 'sidebar';
  const cssVariables = framed ? frameFillVars(resolveFrameStyle(appearance.frameColor)) : {};

  return (
    <span
      aria-hidden
      className={cn(
        'flex h-20 w-full overflow-hidden rounded-md border bg-background',
        framed && 'frame-fill',
        rail ? 'flex-row' : 'flex-col',
        atEnd && (rail ? 'flex-row-reverse' : 'flex-col-reverse'),
      )}
      style={cssVariables}
    >
      <span
        className={cn(
          'flex shrink-0 items-center gap-1 p-1.5',
          rail ? 'w-5 flex-col' : 'h-5',
          !framed && 'border-b bg-sidebar',
        )}
      >
        {ITEMS.map((item) => (
          <span
            key={item}
            className={cn(
              'rounded-sm',
              rail ? 'size-2' : 'h-2 w-6',
              framed ? 'bg-background/50' : 'bg-muted-foreground/30',
            )}
          />
        ))}
      </span>
      <span
        className={cn(
          'flex-1 bg-background p-2',
          framed && 'rounded-sm',
          layout === 'notch' && (atEnd ? 'mx-1 mt-1' : 'mx-1 mb-1'),
          rail && (atEnd ? 'my-1 ml-1' : 'my-1 mr-1'),
        )}
      >
        <span className="block h-2 w-1/2 rounded-sm bg-muted" />
        <span className="mt-1.5 block h-2 w-3/4 rounded-sm bg-muted" />
      </span>
    </span>
  );
};
