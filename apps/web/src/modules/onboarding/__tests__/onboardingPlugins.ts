import { act } from 'react';

type Remote = () => Promise<unknown>;

const remotes = new Map<string, Remote>();

export const install = (name: string, config: Record<string, unknown>) => {
  remotes.set(name, () => Promise.resolve({ name, path: name, ...config }));
};

export const installSlow = (name: string, extra: Record<string, unknown> = {}) => {
  const waiting: ((config: unknown) => void)[] = [];

  const config = new Promise<unknown>((resolve) => {
    waiting.push(resolve);
  });

  remotes.set(name, () => config);

  return () =>
    act(async () => {
      for (const arrive of waiting) arrive({ name, path: name, ...extra });
    });
};

export const installBroken = (name: string) => {
  remotes.set(name, () => Promise.reject(new Error('remoteEntry.js did not load')));
};

export const uninstallAll = () => remotes.clear();

export const pluginAnswers = () => ({
  data: [...remotes.keys()].map((name) => ({
    name,
    manifest: {
      title: name,
      version: '1.0.0',
      ui: { remote: `${name}_ui`, entry: `https://plugins.test/${name}.js` },
    },
    installation: {
      status: 'active',
      statusReason: null,
      grantedScopes: [],
      installedAt: '2026-11-01T00:00:00.000Z',
    },
    requestedScopes: [],
    needsApproval: false,
  })),
});

export const federationModule = {
  registerRemotes: () => undefined,
  loadRemote: async (id: string) => ({
    CONFIG: await remotes.get(id.replace('_ui/config', ''))?.(),
  }),
};
