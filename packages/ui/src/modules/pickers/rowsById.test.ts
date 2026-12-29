// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vite-plus/test';
import { useRowsById } from './rowsById';

it('shares one request across permutations and clears the selection without fetching', async () => {
  const client = new QueryClient();

  const fetchRows = vi.fn<(ids: string[]) => Promise<{ data: { id: string; label: string }[] }>>(
    async (ids: string[]) => ({
      data: ids.map((id) => ({ id, label: id.toUpperCase() })),
    }),
  );

  const Picker = ({ ids }: { ids: string[] }) => {
    const { byId, loading } = useRowsById(
      (keys) => ({
        queryKey: ['choices', keys],
        queryFn: () => fetchRows(keys),
        staleTime: Infinity,
      }),
      ids,
    );

    return loading ? 'loading' : (byId.get('b')?.label ?? 'empty');
  };

  const host = document.createElement('div');
  const root = createRoot(host);

  const show = (ids: string[]) =>
    act(() =>
      root.render(createElement(QueryClientProvider, { client }, createElement(Picker, { ids }))),
    );

  try {
    show([]);
    expect(host.textContent).toBe('empty');
    expect(fetchRows).not.toHaveBeenCalled();
    show(['b', 'a', 'b']);
    await vi.waitFor(() => expect(host.textContent).toBe('B'));
    expect(fetchRows).toHaveBeenCalledWith(['a', 'b']);
    show(['a', 'b']);
    expect(host.textContent).toBe('B');
    show([]);
    expect(host.textContent).toBe('empty');
    expect(fetchRows).toHaveBeenCalledTimes(1);
  } finally {
    act(() => root.unmount());
    client.clear();
  }
});
