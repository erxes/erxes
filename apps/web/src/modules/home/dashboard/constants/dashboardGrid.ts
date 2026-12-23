import type { TDashboardItem } from '../types/dashboardTypes';

// HomeDashboard's grid-cols-12 auto-rows-10 gap-4 draws the grid these numbers measure.
export const DASHBOARD_GRID_COLUMNS = 12;
export const DASHBOARD_ROW_HEIGHT = 40;
export const DASHBOARD_GRID_GAP = 16;

// Narrower than this the tiles stack in saved order instead of the grid.
export const DASHBOARD_STACK_BELOW_WIDTH = 768;

// The same while editing: stacked tiles can't be moved or taken off, and the catalog has taken
// its width from them.
export const DASHBOARD_EDIT_STACK_BELOW_WIDTH = 480;

export const DASHBOARD_MAX_ITEMS = 40;

// What a user sees until they customize; reset brings this back.
export const DASHBOARD_DEFAULT_LAYOUT: TDashboardItem[] = [
  { id: 'default-assistant-chat', type: 'home.assistant-chat', x: 0, y: 0, w: 7, h: 12 },
  { id: 'default-ai-team', type: 'home.ai-team', x: 7, y: 0, w: 5, h: 5 },
  { id: 'default-needs-you', type: 'home.needs-you', x: 7, y: 5, w: 5, h: 7 },
];

// The same for a member who may not chat: the other tiles share the width.
export const DASHBOARD_DEFAULT_LAYOUT_WITHOUT_CHAT: TDashboardItem[] = [
  { id: 'default-ai-team', type: 'home.ai-team', x: 0, y: 0, w: 6, h: 6 },
  { id: 'default-needs-you', type: 'home.needs-you', x: 6, y: 0, w: 6, h: 6 },
];
