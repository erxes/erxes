import type { Integration as ListedIntegration, IntegrationStatus } from '@erxes/core-contract';
import { Badge, cn } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { usePluginText } from '~/modules/plugins/pluginText';
import type { Integration } from './catalog';

const VARIANT = {
  connected: 'success',
  off: 'secondary',
  attention: 'warning',
  ready: 'info',
  'not-set-up': 'secondary',
} as const;

/** "Connected", "Off", "Needs attention", "Ready" or "Not set up"; nothing while it loads. */
export const IntegrationStatusBadge = ({
  status,
}: {
  status: Pick<IntegrationStatus, 'state'> | null;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations' });

  if (!status) return null;

  const label = {
    connected: t('connected', 'Connected'),
    off: t('off', 'Off'),
    attention: t('attention', 'Needs attention'),
    ready: t('ready', 'Ready'),
    'not-set-up': t('not-set-up', 'Not set up'),
  }[status.state];

  return <Badge variant={VARIANT[status.state]}>{label}</Badge>;
};

/** The integration's name and one line, in the member's language. */
export const useIntegrationText = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations' });
  const text = usePluginText();

  return (integration: ListedIntegration) =>
    integration.plugin
      ? {
          name: text(integration.plugin, integration.name),
          summary: text(integration.plugin, integration.summary),
        }
      : {
          name: t(`name.${integration.key}`, integration.name),
          summary: t(`catalog.${integration.key}`, integration.summary),
        };
};

const MARK_SIZES = {
  sm: { frame: 'size-9 rounded-md', logo: 'size-7', glyph: 'size-4 text-sm' },
  md: { frame: 'size-10 rounded-lg', logo: 'size-8', glyph: 'size-5 text-base' },
  lg: { frame: 'size-14 rounded-lg', logo: 'size-11', glyph: 'size-7 text-xl' },
};

/** The integration's mark in a square, as list rows (`sm`), tiles and its page (`lg`) show it. */
export const IntegrationMark = ({
  integration,
  size = 'md',
}: {
  integration: Integration;
  size?: keyof typeof MARK_SIZES;
}) => {
  const { frame, logo, glyph } = MARK_SIZES[size];

  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center overflow-hidden border',
        integration.logo ? 'bg-white' : 'bg-muted text-primary-text',
        frame,
      )}
    >
      <integration.icon className={integration.logo ? logo : glyph} />
    </span>
  );
};
