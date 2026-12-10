import { z } from 'zod';

/** The entries of a list that parse; a broken one is logged and left out. */
export const validEntries = <T>(
  remote: string,
  key: string,
  value: unknown,
  schema: z.ZodType<T>,
): T[] => {
  const list = z.array(z.unknown()).optional().safeParse(value);

  if (!list.success) {
    console.error(`[plugins] ${remote}: ${key} is not a list`);

    return [];
  }

  return (list.data ?? []).flatMap((entry, index) => {
    const parsed = schema.safeParse(entry);

    if (parsed.success) return [parsed.data];

    console.error(`[plugins] ${remote}: ${key}[${index}] is not valid`, parsed.error.issues);

    return [];
  });
};
