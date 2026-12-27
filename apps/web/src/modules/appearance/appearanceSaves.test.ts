import { QueryClient, queryOptions } from '@tanstack/react-query';
import { expect, it, vi } from 'vite-plus/test';
import { appearanceSaves } from './appearanceSaves';

const session = {
  name: 'Sample',
  appearance: {
    layout: 'default',
    navPosition: 'start',
    frameColor: 'indigo',
    animate: true,
    startPage: null,
  },
} as const;

it('limits overlapping appearance saves to the session and refreshes only after both settle', async () => {
  const client = new QueryClient();
  const { queryKey } = queryOptions({ queryKey: ['session'], queryFn: async () => session });
  client.setQueryData(queryKey, session);
  client.setQueryData(['other'], 'unchanged');
  const cancel = vi.spyOn(client, 'cancelQueries');
  const first = appearanceSaves(client, queryKey);
  const second = appearanceSaves(client, queryKey);

  await first.onMutate({ animate: false });
  await second.onMutate({ navPosition: 'end' });

  expect(cancel.mock.calls).toEqual([[{ queryKey }], [{ queryKey }]]);
  expect(client.getQueryData(queryKey)).toEqual({
    ...session,
    appearance: { ...session.appearance, animate: false, navPosition: 'end' },
  });

  await second.onSettled();
  expect(client.getQueryState(queryKey)?.isInvalidated).toBe(false);
  await first.onSettled();
  expect(client.getQueryState(queryKey)?.isInvalidated).toBe(true);
  expect(client.getQueryState(['other'])?.isInvalidated).toBe(false);
  client.clear();
});
