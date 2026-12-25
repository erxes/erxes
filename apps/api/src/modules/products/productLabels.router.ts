import { db } from '@erxes/core-db';
import { labelSettings, listLabels, saveLabelSettings } from './productLabels.service';
import { scoped } from '~/orpc';

/** Printed product labels: what goes on each, and how the organisation prints them. */
export const productLabelsRouter = {
  list: scoped.productLabels.list.handler(({ input }) => listLabels(db(), input.ids)),
  settings: scoped.productLabels.settings.handler(() => labelSettings(db())),
  saveSettings: scoped.productLabels.saveSettings.handler(({ input }) =>
    saveLabelSettings(db(), input),
  ),
};
