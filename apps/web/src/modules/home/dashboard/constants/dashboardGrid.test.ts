import { expect, it } from 'vite-plus/test';
import { DASHBOARD_DEFAULT_LAYOUT, DASHBOARD_DEFAULT_LAYOUT_WITHOUT_CHAT } from './dashboardGrid';

it('keeps shared tile identities when chat is unavailable', () => {
  expect(DASHBOARD_DEFAULT_LAYOUT.map(({ id, type }) => [id, type])).toEqual([
    ['default-assistant-chat', 'home.assistant-chat'],
    ['default-ai-team', 'home.ai-team'],
    ['default-needs-you', 'home.needs-you'],
  ]);
  expect(
    DASHBOARD_DEFAULT_LAYOUT_WITHOUT_CHAT.map(({ id, type, x, w }) => [id, type, x, w]),
  ).toEqual([
    ['default-ai-team', 'home.ai-team', 0, 6],
    ['default-needs-you', 'home.needs-you', 6, 6],
  ]);
});
