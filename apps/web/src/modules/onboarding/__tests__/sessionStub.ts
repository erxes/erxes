export const stubbed = {
  hasPassword: false,
  fullName: null as string | null,
  username: null as string | null,
  role: 'owner',
  denied: [] as string[],
  permissions: [] as string[],
  startPage: null as string | null,
};

export const sessionModule = {
  useSession: () => ({
    user: {
      id: 'u1',
      email: 'owner@acme.test',
      fullName: stubbed.fullName,
      username: stubbed.username,
      avatarUrl: null,
      role: stubbed.role,
      onboardedAt: null,
    },
    organization: { id: 'o1', name: 'Acme' },
    permissions: stubbed.permissions,
    hasPassword: stubbed.hasPassword,
    appearance: { startPage: stubbed.startPage },
  }),
  useCan: () => (action: string) => !stubbed.denied.includes(action),
  useSessionQuery: () => ({ refetch: () => Promise.resolve() }),
};
