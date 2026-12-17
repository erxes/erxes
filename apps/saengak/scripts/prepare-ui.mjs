import { mkdir, access } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const uiRoot = resolve(root, '.cache/erxes-ui/package/src');

// Install the unmodified local shared-package source archive, not the unrelated
// legacy erxes-ui 0.x package on npm. Only public package exports are consumed.
export async function prepareUi() {
  try {
    await access(resolve(uiRoot, 'components/button.tsx'));
    return;
  } catch {
    /* The package has not been unpacked in this checkout yet. */
  }
  const destination = resolve(root, '.cache/erxes-ui');
  await mkdir(destination, { recursive: true });
  const result = spawnSync(
    'tar',
    ['-xzf', resolve(root, 'vendor/erxes-ui-1.1.0.tgz'), '-C', destination],
    { stdio: 'inherit' },
  );
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error('Could not unpack the erxes-ui package');
}

await prepareUi();
