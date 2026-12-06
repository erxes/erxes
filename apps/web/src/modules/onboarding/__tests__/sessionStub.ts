export const stubbed = { hasPassword: false };

export const sessionModule = {
  useSession: () => ({
    user: {
      id: 'u1',
      email: 'owner@acme.test',
      fullName: null,
      username: null,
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
