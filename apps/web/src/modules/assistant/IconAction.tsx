import { Button, IconTip } from 'erxes-ui';

export const IconAction = ({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) => (
  <IconTip label={label}>
    <Button variant="ghost" size="icon" tone="muted" aria-label={label} onClick={onClick}>
      {children}
    </Button>
  </IconTip>
);
