import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import assistant from '~/i18n/locales/en/assistant.json';
import { stepLabel } from '../stepLabels';
import type { Step } from '../transcriptRows';

const step = (status: Step['status']): Step => ({
  key: 'k1',
  tool: 'listConnectable',
  name: 'listConnectable',
  title: null,
  query: null,
  status,
  input: {},
  output: null,
  error: null,
  at: null,
});

describe('the step that checks what can connect', () => {
  const i18n = createInstance();

  beforeAll(async () => {
    await i18n.init({ lng: 'en', ns: ['assistant'], resources: { en: { assistant } } });
  });

  it('says it is checking, has checked, or could not check', () => {
    const t = i18n.getFixedT('en', 'assistant');

    expect(
      (['running', 'done', 'failed'] as const).map((status) => stepLabel(step(status), t)),
    ).toEqual([
      'Checking what can connect',
      'Checked what can connect',
      'Could not check what can connect',
    ]);
  });
});
