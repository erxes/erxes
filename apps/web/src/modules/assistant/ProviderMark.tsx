import type { AssistantProvider } from '@erxes/core-contract';
import { cn } from 'erxes-ui';
import { logoUrlOf } from '~/modules/settings/integrations/logos';
import { PluginIntegrationLogo } from '~/modules/settings/integrations/PluginIntegrationLogo';

/** A provider's own logo beside its name, on white as its brand draws it; else its initial. */
export const ProviderMark = ({ provider, name }: { provider: AssistantProvider; name: string }) => (
  <span
    className={cn(
      'inline-flex size-5 shrink-0 items-center justify-center overflow-hidden rounded-sm border text-xs',
      logoUrlOf(provider) ? 'bg-white' : 'bg-muted text-primary-text',
    )}
  >
    <PluginIntegrationLogo integrationKey={provider} name={name} className="size-full" />
  </span>
);
