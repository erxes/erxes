export const stubbed = {
  hasPassword: false,
  fullName: null as string | null,
  username: null as string | null,
  role: 'owner',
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
    permissions: [],
    hasPassword: stubbed.hasPassword,
  }),
  useCan: () => () => true,
  useSessionQuery: () => ({ refetch: () => Promise.resolve() }),
};
