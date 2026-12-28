import { INTEGRATION_UIS } from '@erxes/integrations/ui';
import { cn } from 'erxes-ui';
import type { ComponentType } from 'react';

const FILES = import.meta.glob<string>('./logos/*.{png,svg,webp}', {
  eager: true,
  query: '?url',
  import: 'default',
});

const BY_BRAND = new Map([
  ...Object.entries(FILES).map(([path, url]) => [path.replace(/^.*\/|\.\w+$/g, ''), url] as const),
  ...INTEGRATION_UIS.map(({ key, logo }) => [key, logo] as const),
]);

export const packageUiOf = (key: string) => INTEGRATION_UIS.find((ui) => ui.key === key);

const BRAND_OF: Record<string, string> = {
  'golomt-cgw': 'golomt',
  golomtcgw: 'golomt',
  'khanbank-cgw': 'khanbank',
  'khanbank-terminal': 'khanbank',
  'golomt-terminal': 'golomt',
  'tdb-terminal': 'tdb',
  'tdb-cgw': 'tdb',
  tdbcgw: 'tdb',
  quickqr: 'qpay',
  'erxes-ai': 'erxes',
};

type Mark = ComponentType<{ className?: string }>;

const marks = new Map<string, Mark | null>();

const logoMark = (url: string): Mark => {
  const LogoMark = ({ className }: { className?: string }) => (
    <img src={url} alt="" className={cn('rounded-sm object-contain', className)} />
  );

  return LogoMark;
};

const initials = new Map<string, Mark>();

export const initialMark = (name: string): Mark => {
  const known = initials.get(name);

  if (known) return known;

  const InitialMark = ({ className }: { className?: string }) => (
    <span
      aria-hidden
      className={cn('flex items-center justify-center font-semibold leading-none', className)}
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );

  initials.set(name, InitialMark);

  return InitialMark;
};

export const logoOf = (key: string): Mark | null => {
  if (!marks.has(key)) {
    const url = logoUrlOf(key);

    marks.set(key, url ? logoMark(url) : null);
  }

  return marks.get(key) ?? null;
};

/** The logo's file for an integration key, or undefined when core has none. */
export const logoUrlOf = (key: string) => BY_BRAND.get(BRAND_OF[key] ?? key);
