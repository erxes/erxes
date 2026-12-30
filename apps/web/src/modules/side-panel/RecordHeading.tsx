import { cn } from 'erxes-ui';
import { type ReactNode, useRef } from 'react';
import { useKeepRecordName } from './recordNames';

/**
 * What the record is, above its tabs and never scrolled away: its picture, its name large, and a
 * line with its status and whom it is for.
 */
export const RecordHeading = ({
  avatar,
  title,
  subtitle,
  className,
}: {
  avatar?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  className?: string;
}) => {
  const nameRef = useRef<HTMLHeadingElement>(null);

  useKeepRecordName(nameRef);

  return (
    <header className={cn('flex flex-none items-start gap-3', className)}>
      {avatar && <div className="flex min-h-9 flex-none items-center">{avatar}</div>}
      <div className="min-w-0 flex-1">
        {/* An editable name's button, alone or in a fieldset, has padding of its own: the text still
          lines up. */}
        <h2
          ref={nameRef}
          data-record-title
          className="flex min-h-9 min-w-0 items-center text-lg leading-6 font-semibold wrap-anywhere has-[>button,>fieldset>button]:-ml-1"
        >
          {title}
        </h2>
        {subtitle && (
          <div
            data-record-links
            className="flex min-w-0 flex-wrap items-center gap-2 pt-0.5 text-sm empty:hidden"
          >
            {subtitle}
          </div>
        )}
      </div>
    </header>
  );
};
