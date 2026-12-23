/** A unique browser tab per draft, without putting picker state into a link to a record. */
const PREFIX = 'erxes-pick-';

export const PICK_RESULT = 'erxes-page-selection';

export const pickerName = (remaining: number) => `${PREFIX}${remaining}-${crypto.randomUUID()}`;

export const pickerLimit =
  typeof window !== 'undefined' && window.name?.startsWith(PREFIX)
    ? Number(window.name.slice(PREFIX.length).split('-')[0])
    : 0;
