import { cn } from 'erxes-ui';
import type { ReactNode } from 'react';

/** One setting: what it is and what it does on the left, its control on the right. */
export const SettingRow = ({
  label,
  text,
  warning = false,
  note,
  children,
}: {
  label: string;
  text: ReactNode;
  warning?: boolean;
  /** Under both, across the row. */
  note?: ReactNode;
  children?: ReactNode;
}) => (
  <div className="flex flex-col gap-3 px-4 py-3.5 sm:px-5">
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5">
      <div className="min-w-0 flex-1 basis-36 space-y-1">
        <p className="text-sm font-medium">{label}</p>
        <div className={cn('text-xs', warning ? 'text-warning-text' : 'text-muted-foreground')}>
          {text}
        </div>
      </div>
      {children}
    </div>
    {note}
  </div>
);

/** A setting's value where the member can't change it. */
export const SettingValue = ({ children }: { children: ReactNode }) => (
  <span className="text-sm font-medium">{children}</span>
);
