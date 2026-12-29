import { IconAlertCircle } from '@tabler/icons-react';
import { cn } from 'erxes-ui';
import { useUiHost } from '../host';
import { useInAsk } from './ask';
import { weighted } from './children';

export const Problems = ({
  id,
  messages,
}: {
  id: string;
  messages: readonly string[] | undefined;
}) =>
  messages?.length ? (
    <p
      id={id}
      role="alert"
      className="flex items-center gap-1.5 text-xs font-medium text-(--a2-bad-ink)"
    >
      <IconAlertCircle aria-hidden className="size-3.5 shrink-0" />
      <span>{messages[0]}</span>
    </p>
  ) : null;

export const Field = ({
  label,
  htmlFor,
  weight,
  className,
  children,
}: {
  label: string | undefined;
  htmlFor?: string;
  weight?: number;
  className?: string;
  children: React.ReactNode;
}) => {
  const plain = useInAsk();
  const question = useUiHost().stage !== null && !plain;

  return (
    <div
      style={{ '--weight': weight }}
      className={cn(
        'flex min-w-0 flex-col gap-1.5',
        question && 'gap-4',
        weighted(weight),
        className,
      )}
    >
      {label && (
        <label
          htmlFor={htmlFor}
          className={cn(
            'select-none',
            question
              ? 'text-lg font-semibold tracking-tight text-(--a2-ink)'
              : plain
                ? 'text-xs font-medium text-(--a2-ink-muted)'
                : 'text-xs font-medium tracking-tight text-(--a2-ink-muted)',
          )}
        >
          {label}
        </label>
      )}
      {question ? <div className="@container w-full">{children}</div> : children}
    </div>
  );
};
