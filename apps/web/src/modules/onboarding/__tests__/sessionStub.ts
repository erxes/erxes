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
    hasPassword: false,
  }),
  useCan: () => () => true,
  useSessionQuery: () => ({ refetch: () => Promise.resolve() }),
};
