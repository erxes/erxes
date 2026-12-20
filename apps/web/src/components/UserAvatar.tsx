import { AiMark, Avatar, type AvatarProps, cn } from 'erxes-ui';

export const initials = (name: string) =>
  name
    .split(/[\s@._-]+/)
    // `Nomin (Agency)` reads NA: brackets and other marks are no one's initial.
    .map((part) => part.replace(/[^\p{L}\p{N}]/gu, ''))
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') || '?';

/** A team member's avatar: square, 28px unless the screen sizes it, initials without a photo. */
export const UserAvatar = ({
  name,
  src,
  ai = false,
  className,
  corners = 'square',
  ...variants
}: Pick<AvatarProps, 'corners' | 'ring' | 'size'> & {
  name: string;
  src?: string | null;
  ai?: boolean;
  className?: string;
}) => (
  <Avatar corners={corners} {...variants} className={cn('size-7', className)}>
    {/* Full URLs and core file addresses (`/core/v1/files/<id>/download`). */}
    {src && /^(https?:\/\/|\/core\/)/.test(src) && <Avatar.Image src={src} alt="" />}
    <Avatar.Fallback>{ai ? <AiMark /> : initials(name)}</Avatar.Fallback>
  </Avatar>
);
