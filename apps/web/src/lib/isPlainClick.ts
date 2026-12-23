import type { MouseEvent } from 'react';

/** A click the page handles itself; a modified one keeps the link's own behaviour (new tab, …). */
export const isPlainClick = (event: MouseEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
