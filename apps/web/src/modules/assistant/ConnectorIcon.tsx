import { IconPlugConnected } from '@tabler/icons-react';
import { cn } from 'erxes-ui';
import { useState } from 'react';

/** A picture core read itself, or an app's logo on the one host they come from. */
const SAFE_ICON =
  /^(data:image\/(png|jpeg|webp|gif|x-icon);base64,[A-Za-z0-9+/]+={0,2}|https:\/\/assets\.withone\.ai\/connectors\/[\w.-]+\.svg)$/;

const FRAME = {
  xs: 'size-4 rounded-sm p-px',
  sm: 'size-5 rounded-sm p-0.5',
  md: 'size-7 rounded-md p-1',
  lg: 'size-9 rounded-md p-1.5',
};

const GLYPH = { xs: 'size-3', sm: 'size-3.5', md: 'size-4', lg: 'size-4' };

const safeIconUrl = (iconUrl: string | null | undefined) =>
  iconUrl && SAFE_ICON.test(iconUrl) ? iconUrl : null;

export const ConnectorIcon = ({
  iconUrl,
  name,
  size = 'sm',
  className,
}: {
  iconUrl?: string | null;
  name?: string;
  size?: keyof typeof FRAME;
  className?: string;
}) => {
  const [failed, setFailed] = useState<string | null>(null);
  const src = safeIconUrl(iconUrl);
  const shown = src !== null && src !== failed;

  return (
    <span
      title={name}
      data-connector-icon={shown ? 'logo' : 'fallback'}
      className={cn(
        'inline-grid shrink-0 place-items-center overflow-hidden border',
        shown ? 'bg-white' : 'bg-muted',
        FRAME[size],
        className,
      )}
    >
      {shown ? (
        <img
          src={src}
          alt=""
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          className="size-full object-contain"
          onError={() => setFailed(src)}
        />
      ) : (
        <IconPlugConnected aria-hidden className={cn('text-muted-foreground', GLYPH[size])} />
      )}
    </span>
  );
};
