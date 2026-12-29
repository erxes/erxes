import { Badge, useFormat } from 'erxes-ui';
import { type ReactNode, useId } from 'react';

/** A titled part of a settings page: its name, how many it lists, and its action beside them. */
export const ListSection = ({
  title,
  count,
  description,
  action,
  children,
}: {
  title: string;
  count?: number;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) => {
  const id = useId();
  const { number } = useFormat();

  return (
    <section aria-labelledby={id} className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 basis-60 space-y-0.5">
          <div className="flex items-center gap-2">
            <h2 id={id} className="text-sm font-semibold">
              {title}
            </h2>
            {count !== undefined && (
              <Badge variant="muted" size="sm">
                {number(count)}
              </Badge>
            )}
          </div>
          {description && <p className="text-xs text-muted-foreground">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
};
