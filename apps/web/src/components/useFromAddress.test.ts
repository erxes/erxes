import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { useFromAddress, useFromStale } from './useFromAddress';

type SenderQuery = () => { data: { address: string; domains: string[] } | undefined };

const query = vi.hoisted(() => vi.fn<SenderQuery>());

vi.mock('@tanstack/react-query', () => ({ useQuery: query }));

vi.mock('@erxes/core-contract/client', () => ({
  orpc: { emails: { sender: { queryOptions: () => ({}) } } },
}));

describe('saved From addresses', () => {
  beforeEach(() => {
    query.mockReturnValue({
      data: { address: 'Owner@example.org', domains: ['verified.example'] },
    });
  });

  it('keeps an unverified address visible but blocks sending until the domain changes', () => {
    const change = vi.fn<(value: string | null) => void>();
    const saved = useFromAddress('news@old.example', change);
    expect(saved.stale).toBe(true);
    expect(useFromStale('news@old.example')).toBe(true);
    expect(saved.options).toEqual(['verified.example', 'old.example']);
    saved.setDomain('verified.example');
    expect(change).toHaveBeenCalledWith('news@verified.example');
  });

  it.each([null, 'owner@EXAMPLE.ORG', 'alerts@VERIFIED.EXAMPLE'])(
    'accepts the default or a verified domain: %s',
    (address) => {
      expect(useFromStale(address)).toBe(false);
      expect(useFromAddress(address, vi.fn<(value: string | null) => void>()).stale).toBe(false);
    },
  );

  it('does not mark a saved address stale while sender settings load', () => {
    query.mockReturnValue({ data: undefined });
    expect(useFromStale('news@old.example')).toBe(false);
  });
});
