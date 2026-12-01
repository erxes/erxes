import { describe, expect, it } from 'vite-plus/test';
import { parsePluginConfig } from '~/modules/plugins/pluginConfig';
import { pluginReportsOf } from '../pluginReports';

const slot = () => null;

const config = parsePluginConfig('cyberdyne_ui', {
  name: 'cyberdyne',
  path: 'cyberdyne',
  reports: [
    {
      name: 'daily-revenue',
      title: 'Daily revenue',
      icon: slot,
      permission: 'cyberdyne.overview.view',
      component: slot,
    },
    { name: 'stock', title: 'Stock', icon: slot, component: slot },
  ],
});

const plugins = config ? [{ remote: 'cyberdyne_ui', config }] : [];

const opened = (permissions: string[]) =>
  pluginReportsOf(plugins, (action) => permissions.includes(action)).map(({ path }) => path);

describe('plugin reports a member may open', () => {
  it('lists each under /reports/<plugin>/<name>', () => {
    expect(opened(['cyberdyne.overview.view'])).toEqual([
      '/reports/cyberdyne/daily-revenue',
      '/reports/cyberdyne/stock',
    ]);
  });

  it('leaves out a report whose permission the member lacks', () => {
    expect(opened([])).toEqual(['/reports/cyberdyne/stock']);
  });
});
