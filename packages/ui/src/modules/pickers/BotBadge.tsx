import { IconRobot } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '../../components/badge';
import { cn } from '../../lib/utils';

/** A bot's mark beside its name: a robot and its plugin's name. */
export const BotBadge = ({ plugin, className }: { plugin: string; className?: string }) => {
  const { t } = useTranslation(undefined, { bindI18nStore: 'added' });

  const name = t(plugin, {
    ns: plugin,
    defaultValue: plugin.charAt(0).toUpperCase() + plugin.slice(1),
    nsSeparator: false,
    keySeparator: false,
  });

  const bot = t('member.bot', { ns: 'ui', defaultValue: 'Bot' });

  return (
    <Badge
      variant="info"
      size="sm"
      className={cn('h-5 max-w-40 shrink-0', className)}
      title={`${bot} · ${name}`}
      aria-label={`${bot} · ${name}`}
    >
      <IconRobot />
      <span className="truncate">{name}</span>
    </Badge>
  );
};
