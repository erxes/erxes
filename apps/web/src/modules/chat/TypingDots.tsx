import { cn } from 'erxes-ui';

/** Three dots rising in turn: someone is writing. */
export const TypingDots = ({ className }: { className?: string }) => (
  <span className={cn('flex shrink-0 items-center gap-1 text-muted-foreground', className)}>
    <span className="size-1.5 rounded-full bg-current typing-dot" />
    <span className="size-1.5 rounded-full bg-current typing-dot" />
    <span className="size-1.5 rounded-full bg-current typing-dot" />
  </span>
);
