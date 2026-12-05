export const IS_MAC =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent);

export const modShortcut = (key: string) => (IS_MAC ? `⌘${key}` : `Ctrl+${key}`);
