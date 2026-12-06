export const stubbed = {
  hasPassword: false,
  fullName: null as string | null,
  username: null as string | null,
};

export const sessionModule = {
  useSession: () => ({
    user: {
      id: 'u1',
      email: 'owner@acme.test',
      fullName: stubbed.fullName,
      username: stubbed.username,
      avatarUrl: null,
      role: 'owner',
      onboardedAt: null,
    },
    organization: { id: 'o1', name: 'Acme' },
    permissions: [],
    hasPassword: stubbed.hasPassword,
  }),
  useCan: () => () => true,
  useSessionQuery: () => ({ refetch: () => Promise.resolve() }),
};
