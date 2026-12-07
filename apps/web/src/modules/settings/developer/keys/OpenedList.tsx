import { Badge } from 'erxes-ui';

export const OpenedList = ({
  items,
}: {
  items: { name: string; label: string; level: string }[];
}) => (
  <ul className="space-y-2">
    {items.map((item) => (
      <li key={item.name} className="flex items-center justify-between gap-3 text-sm">
        <span className="truncate">{item.label}</span>
        <Badge variant="secondary">{item.level}</Badge>
      </li>
    ))}
  </ul>
);
