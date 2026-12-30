import type { Icon } from '@tabler/icons-react';

export const RecordTableInlineHead = ({
  icon: HeadIcon,
  label,
  iconOnly = false,
}: {
  icon?: Icon;
  label: string;
  /** For a narrow column, such as a picture's: the label is only read out and in the column menu. */
  iconOnly?: boolean;
}) => (
  <div className="flex items-center gap-1">
    {HeadIcon && <HeadIcon className="size-4" />}
    {iconOnly ? <span className="sr-only">{label}</span> : label}
  </div>
);
