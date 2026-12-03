import type { KnipConfig } from 'knip';

const config: KnipConfig = {
  workspaces: {
    '.': {
      entry: ['{tools,migration,scripts}/*.ts'],
      project: ['*.ts', '{tools,migration,scripts}/**/*.ts'],
      // The check task runs it: oxlint calls tsrs-lint through OXLINT_TSGOLINT_PATH.
      ignoreDependencies: ['tsrs'],
    },
    api: {
      project: ['src/**/*.ts'],
    },
    ui: {
      entry: ['src/config.tsx', 'src/__Pascal__.tsx'],
      project: ['src/**/*.{ts,tsx,css}'],
    },
  },
};

export default config;
