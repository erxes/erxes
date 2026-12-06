import { Skeleton } from 'erxes-ui';

/** The chat list's shape while it loads: a heading and a few rows. */
export const RailSkeleton = () => (
  <div className="flex flex-col gap-2 px-2 pt-2">
    <Skeleton className="h-4 w-20" />
    <Skeleton className="h-6 w-full" />
    <Skeleton className="h-6 w-4/5" />
    <Skeleton className="h-6 w-3/5" />
  </div>
);
