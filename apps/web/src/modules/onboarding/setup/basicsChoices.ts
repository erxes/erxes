import {
  type Icon,
  IconBriefcase,
  IconBuilding,
  IconBuildingStore,
  IconChartLine,
  IconHeadset,
  IconHome,
  IconShoppingCart,
  IconSpeakerphone,
  IconToolsKitchen2,
  IconTruck,
  IconUsersGroup,
} from '@tabler/icons-react';
import type { OptionCard } from '~/components/OptionCards';
import { useMemberAppearance } from '~/modules/appearance/useAppearance';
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

const NOT_A_START = new Set(['reports', 'objects']);

export const HOME = '/';

export const useStartOptions = (homeLabel: string): OptionCard<string>[] => {
  const { startPage } = useMemberAppearance();
  const apps = useNavApps();

  return [
    { key: HOME, label: homeLabel, icon: IconHome },
    ...apps
      .filter((app) => !NOT_A_START.has(app.id) || app.path === startPage)
      .map((app) => ({ key: app.path, label: app.label, icon: app.icon })),
  ];
};

export const answered = (picked: Picked) =>
  picked.keys.some((key) => key !== OTHER) ||
  (picked.keys.includes(OTHER) && picked.other.trim() !== '');

export const described = (picked: Picked, options: readonly OptionCard<string>[]) =>
  [
    ...picked.keys
      .filter((key) => key !== OTHER)
      .flatMap((key) => options.find((option) => option.key === key)?.label ?? []),
    ...(picked.keys.includes(OTHER) && picked.other.trim() ? [picked.other.trim()] : []),
  ].join(', ');
