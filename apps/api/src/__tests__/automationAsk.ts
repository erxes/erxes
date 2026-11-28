import { settle } from './settle';
import type { CoreClient } from './support';

export const askThroughAutomation = async (api: CoreClient, name: string, prompt: string) => {
  const { id } = await api.automations.create({
    name,
    definition: {
      trigger: { kind: 'manual' },
      steps: [{ id: 'ask', type: 'action', action: 'core.assistant.ask', input: { prompt } }],
    },
  });

  await api.automations.activate({ id });
  await api.automations.start({ id });
  await settle();

  const [run] = (await api.automations.runs({ id, limit: 10 })).data;

  if (!run) throw new Error('no run started');

  return api.automations.run({ runId: run.id });
};
