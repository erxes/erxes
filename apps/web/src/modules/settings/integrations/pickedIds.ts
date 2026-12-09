/** A record picker's value (one id, several, or none) as a list. */
export const pickedIds = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value : value ? [value] : [];

/** A record picker's one id, or null for none. */
export const pickedId = (value: string | string[] | undefined) => pickedIds(value)[0] ?? null;
