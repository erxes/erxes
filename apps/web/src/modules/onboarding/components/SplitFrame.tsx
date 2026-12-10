import { cn } from 'erxes-ui';
import type { ReactNode } from 'react';
import { Logo } from '~/modules/auth/components/Logo';

export const SplitFrame = ({ header, children }: { header?: ReactNode; children: ReactNode }) => (
  <div className="grid min-h-dvh w-full bg-background lg:grid-cols-welcome">
    <aside aria-hidden className="welcome-backdrop sticky top-0 hidden h-dvh lg:block">
      <Logo className="absolute bottom-8 left-8 h-6 text-foreground" />
    </aside>
    <div className="@container flex min-w-0 flex-col">
      <header
        className={cn(
          'grid grid-cols-2 items-start gap-x-4 gap-y-5 px-4 pt-4 sm:px-6 sm:pt-6 @3xl:grid-cols-welcome-header',
          !header && 'lg:hidden',
        )}
      >
        <Logo className="col-start-1 row-start-1 h-6 text-foreground lg:hidden" />
        {header}
      </header>
      {children}
    </div>
  </div>
);
