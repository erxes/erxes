import { IconBox, IconMessageQuestion } from '@tabler/icons-react';
import type { IUIConfig } from 'erxes-ui';
import { lazy } from 'react';
import { HELPER } from '@/helper/helperKey.ts';
import { ITEM_TYPE } from '@/items/useItems.ts';
import { PLUGIN } from '~/orpc.ts';

// Loaded when an item first opens: web loads `./config` for every page.
const panel = () => import('@/items/ItemPanel.tsx');
const ItemTitle = lazy(async () => ({ default: (await panel()).ItemTitle }));
const ItemDetail = lazy(async () => ({ default: (await panel()).ItemDetail }));
const ItemNew = lazy(async () => ({ default: (await panel()).ItemNew }));
const helper = () => import('@/helper/Helper.tsx');
const AskHelper = lazy(async () => ({ default: (await helper()).AskHelper }));
const ItemCard = lazy(async () => ({ default: (await helper()).ItemCard }));
const teammate = () => import('@/teammate/Teammate.tsx');
const TeammateSection = lazy(async () => ({ default: (await teammate()).TeammateSection }));
const TeammateTab = lazy(async () => ({ default: (await teammate()).TeammateTab }));

/**
 * What web reads from `./config`: the app tab, the page module under `/__id__/*`, and the
 * records core's side panel opens. Core draws an item's panel; these slots fill it. An item
 * expands to `/__id__/<id>` (`__Pascal__.tsx`). The helper agent talks in core's assistant
 * chat, with its icon and the item's card; the panel's "Ask helper" opens it.
 */
export const CONFIG: IUIConfig = {
  name: PLUGIN,
  path: PLUGIN,
  icon: IconBox,
  modules: [{ name: PLUGIN, path: PLUGIN, icon: IconBox }],
  recordTypes: [
    {
      contentType: ITEM_TYPE,
      title: 'Item',
      icon: IconBox,
      detailPath: (id) => `/${PLUGIN}/${encodeURIComponent(id)}`,
      Title: ItemTitle,
      Actions: AskHelper,
      Detail: ItemDetail,
      New: ItemNew,
    },
  ],
  assistantAgents: [{ key: HELPER, icon: IconMessageQuestion, Card: ItemCard }],
  recordExtensions: [
    {
      name: 'teammate',
      hosts: ['core:agent'],
      title: '__title__',
      icon: IconBox,
      Detail: TeammateSection,
    },
  ],
  relationTabs: [
    {
      name: 'teammate',
      title: '__title__',
      icon: IconBox,
      hosts: ['core:agent'],
      component: TeammateTab,
    },
  ],
};
