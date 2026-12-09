import {
  type Icon,
  IconBriefcase,
  IconBuilding,
  IconBuildingStore,
  IconChartLine,
  IconHeadset,
  IconShoppingCart,
  IconSpeakerphone,
  IconToolsKitchen2,
  IconTruck,
  IconUsersGroup,
} from '@tabler/icons-react';
import type { OptionCard } from '~/components/OptionCards';
import { useNavApps } from '~/modules/navigation/apps';

export const OTHER = 'other';

export interface Picked {
  keys: string[];
  other: string;
}

export const NOTHING_PICKED: Picked = { keys: [], other: '' };

interface Choice {
  key: string;
  icon: Icon;
}

export const BUSINESS_KINDS: Choice[] = [
  { key: 'store', icon: IconBuildingStore },
  { key: 'services', icon: IconBriefcase },
  { key: 'food', icon: IconToolsKitchen2 },
  { key: 'online', icon: IconShoppingCart },
  { key: 'b2b', icon: IconBuilding },
];

export const ROLES: Choice[] = [
  { key: 'sales', icon: IconChartLine },
  { key: 'support', icon: IconHeadset },
  { key: 'marketing', icon: IconSpeakerphone },
  { key: 'operations', icon: IconTruck },
  { key: 'management', icon: IconUsersGroup },
];

const NOT_A_FOCUS = new Set(['reports', 'objects']);

export const useFocusOptions = (): OptionCard<string>[] =>
  useNavApps()
    .filter((app) => !NOT_A_FOCUS.has(app.id))
    .map((app) => ({ key: app.id, label: app.label, icon: app.icon }));

export const toggled = (picked: Picked, key: string, multiple: boolean): Picked => {
  if (!multiple) return { ...picked, keys: [key] };

  return {
    ...picked,
    keys: picked.keys.includes(key)
      ? picked.keys.filter((value) => value !== key)
      : [...picked.keys, key],
  };
};

export const answered = (picked: Picked) =>
  picked.keys.some((key) => key !== OTHER) ||
  (picked.keys.includes(OTHER) && picked.other.trim() !== '');

export const described = (picked: Picked, options: readonly OptionCard<string>[]) =>
  [
    ...picked.keys.flatMap((key) => options.find((option) => option.key === key)?.label ?? []),
    ...(picked.keys.includes(OTHER) && picked.other.trim() ? [picked.other.trim()] : []),
  ].join(', ');
