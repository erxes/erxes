import { cpSync } from 'node:fs';
import { defineConfig } from 'tsdown';

// One ESM bundle; workspace packages are inlined, npm packages stay external
// (OpenTelemetry patches http, express and pg only as node loads them).
export default defineConfig({
  // The server, its tracing preload (`node --import ./dist/instrumentation.js dist/main.js`),
  // and the operator commands a container runs without tsx:
  //   node dist/migrate.js · node dist/grant.js <role> · node dist/plugin-role.js <plugin>
  entry: {
    main: 'src/main.ts',
    instrumentation: 'src/instrumentation.ts',
    migrate: 'scripts/migrate.ts',
    grant: 'scripts/grant.ts',
    'plugin-role': 'scripts/plugin-role.ts',
    // The compute runner (COMPUTE_URL) and the workers it and the API run.
    compute: 'src/compute/main.ts',
    'documentText.worker': 'src/modules/assistant/documentText.worker.ts',
    'codeMode.worker': 'src/modules/apiTools/codeMode.worker.ts',
    'documents.worker': 'src/modules/apiTools/documents.worker.ts',
  },
  platform: 'node',
  target: 'node26',
  // The package is "type": "module", so `.js` is ESM.
  fixedExtension: false,
  sourcemap: true,
  deps: { alwaysBundle: [/^@erxes\//] },
  // The bundle applies core's migrations at startup and bundles the Remotion studio: ship both next to it.
  onSuccess: () => {
    cpSync('../../packages/db/drizzle', 'dist/drizzle', { recursive: true });
    cpSync('src/modules/assistant/video/studio', 'dist/video-studio', { recursive: true });
  },
});
