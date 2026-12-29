import { fakeOneVault } from '../apps/api/src/__tests__/fakeOneVault';
import { VAULT_PORT } from './appVault';

const vault = await fakeOneVault(VAULT_PORT);

process.once('SIGTERM', () => void vault.close().then(() => process.exit(0)));
