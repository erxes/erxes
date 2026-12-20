import type { ChatBridge } from '@erxes/core-contract';
import {
  IconBrandDiscord,
  IconBrandSlack,
  IconBrandTelegram,
  IconWebhook,
} from '@tabler/icons-react';

type Provider = ChatBridge['provider'];

/** Each app a channel bridges to: its name and mark. */
export const PROVIDERS: Record<Provider, { name: string; icon: typeof IconBrandSlack }> = {
  slack: { name: 'Slack', icon: IconBrandSlack },
  discord: { name: 'Discord', icon: IconBrandDiscord },
  telegram: { name: 'Telegram', icon: IconBrandTelegram },
  webhook: { name: 'Webhook', icon: IconWebhook },
};

export const PROVIDER_ORDER: Provider[] = ['slack', 'discord', 'telegram', 'webhook'];
