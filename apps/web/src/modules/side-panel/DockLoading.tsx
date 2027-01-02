import { cn, Spinner } from 'erxes-ui';
import { DOCK_CLASS } from './dock';

/** Holds the place of a docked panel while its code loads. */
export const DockLoading = ({ width }: { width: number }) => (
  <div
    style={{ '--panel-width': `${width}px` }}
    className={cn(
      'flex w-(--panel-width) flex-none items-center justify-center border-l bg-background',
      DOCK_CLASS,
      'max-md:hidden',
    )}
  >
    <Spinner />
  </div>
);
