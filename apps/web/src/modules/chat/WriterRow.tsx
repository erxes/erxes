import type { User } from '@erxes/core-contract';
import { Badge } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

/** What someone says or writes now, laid out as the message it is about to be. */
export const WriterRow = ({
  face,
  name,
  kind,
  children,
  'aria-hidden': hidden,
}: {
  face: ReactNode;
  name: string;
  kind: User['kind'] | undefined;
  children: ReactNode;
  'aria-hidden'?: boolean;
}) => {
  const { t } = useTranslation('chat');

  return (
    <div className="flex gap-3" aria-hidden={hidden}>
      <div aria-hidden className="flex w-9 shrink-0 justify-center">
        {face}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-baseline gap-2">
          <span className="truncate text-sm font-semibold text-foreground">{name}</span>
          {kind === 'agent' && (
            <Badge variant="secondary" size="sm">
              {t('ai-employee', 'AI employee')}
            </Badge>
          )}
        </div>
        {children}
      </div>
    </div>
  );
};
