import { fakeModel } from '../apps/api/src/__tests__/fakeModel';
import { MODEL_KEY, MODEL_PORT, script, titles } from './assistantModel';

const model = await fakeModel(MODEL_KEY, MODEL_PORT);

// Two models to pick between; the first is the default.
model.models(['kimi-k3', 'kimi-k2.6']);

model.script(script);

model.titles(titles);

process.once('SIGTERM', () => void model.close().then(() => process.exit(0)));
