import { IconInfoCircle } from '@tabler/icons-react';
import { cn } from 'erxes-ui/lib/utils';
import { Button } from './button';
import { Tooltip } from './tooltip';
import React from 'react';
import { useTranslation } from 'react-i18next';

const InfoCardRoot = ({
  title,
  description,
  children,
  className,
}: {
  title: string;
  description?: string;
  children?: React.ReactNode;
  className?: string;
}) => {
  const { t } = useTranslation('ui', { keyPrefix: 'info-card' });

  return (
    <div className={cn('flex flex-col bg-foreground/5 rounded-xl p-1 pt-0', className)}>
      <div className="flex items-center justify-between h-7 pl-2 pr-1 shrink-0">
        <h3 className="font-medium text-xs font-mono uppercase">{title}</h3>
        {!!description && (
          <Tooltip.Provider>
            <Tooltip>
              <Tooltip.Trigger
                render={
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t('about', 'About {{title}}', { title })}
                    className="size-6 text-accent-foreground"
                  />
                }
              >
                <IconInfoCircle className="size-4" />
              </Tooltip.Trigger>
              <Tooltip.Content>{description}</Tooltip.Content>
            </Tooltip>
          </Tooltip.Provider>
        )}
      </div>
      {children}
    </div>
  );
};

const InfoCardContent = ({ ref, children, className, ...props }: React.ComponentProps<'div'>) => {
  return (
    <div
      ref={ref}
      className={cn(
        'flex flex-col gap-3 bg-background rounded-lg p-3 shadow-sm flex-auto',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
};

/**
 * A tinted dashboard tile: a caps title, an info tip and a content box.
 * `description` shows in the tooltip behind the info icon.
 */
export const InfoCard = Object.assign(InfoCardRoot, {
  Content: InfoCardContent,
});
