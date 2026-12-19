import { fileIdOf } from '~/lib/files';
import { isReferenceHref } from './references';

/** A link to a file of this workspace opens without the notice a link to another site gets. */
export const REPLY_LINK_SAFETY = {
  enabled: true,
  onLinkCheck: (url: string) => fileIdOf(url) !== null,
};

const SAFE_SCHEMES = new Set(['http:', 'https:', 'mailto:']);

export const replyLink = (url: string): string | null => {
  const trimmed = url.trim();

  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;

  if (isReferenceHref(trimmed)) return trimmed;

  return URL.canParse(trimmed) && SAFE_SCHEMES.has(new URL(trimmed).protocol) ? trimmed : null;
};
