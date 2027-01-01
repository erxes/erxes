import type { AssistantMessagePart, AssistantProvider, coreContract } from '@erxes/core-contract';
import type { InferContractRouterOutputs } from '@orpc/contract';
import type { ChatAgentRef, PickedModel } from './assistantState';
import type { WhenBusy } from './waitingMessages';

type Catalog = InferContractRouterOutputs<typeof coreContract>['assistant']['models']['data'];

type CatalogModel = Catalog[number]['models'][number];

export interface ModelRun {
  provider: AssistantProvider;
  model: string | undefined;
  label: string | null;
  source: string | null;
}

type Settings = InferContractRouterOutputs<typeof coreContract>['assistant']['settings'];

interface Choice {
  providers: AssistantProvider[];
  preferred: Pick<Settings, 'defaultProvider' | 'defaultModel'>;
  catalog: (Omit<Catalog[number], 'models'> & {
    models: Pick<CatalogModel, 'id' | 'name' | 'recommended'>[];
  })[];
  picked: PickedModel;
}

const connectedOf = (
  providers: AssistantProvider[],
  provider: AssistantProvider | null | undefined,
) => providers.find((candidate) => candidate === provider);

export const modelToRun = ({ providers, preferred, catalog, picked }: Choice): ModelRun | null => {
  const kept = connectedOf(providers, picked.provider);
  const provider = kept ?? connectedOf(providers, preferred.defaultProvider) ?? providers[0];

  if (!provider) return null;

  const groups = catalog.filter((entry) => entry.provider === provider);
  const models = groups.flatMap((entry) => entry.models);

  const wanted =
    (kept ? picked.model : undefined) ??
    (provider === preferred.defaultProvider ? (preferred.defaultModel ?? undefined) : undefined);

  const model =
    (wanted ? models.find((entry) => entry.id === wanted) : undefined) ??
    models.find((entry) => entry.recommended) ??
    models[0];

  const id = model?.id ?? wanted;

  return {
    provider,
    model: id,
    label: model ? (model.name ?? model.id) : (id ?? null),
    source:
      groups.find((entry) => entry.models.some(({ id: listed }) => listed === id))?.label ?? null,
  };
};

/**
 * What `assistant.send` gets: the message, its thread (or, starting one with a plugin's agent or
 * an AI employee, who that is), and the model that will run. An AI employee runs on its own.
 */
export const sendRequest = ({
  threadId,
  agent,
  actsAs = null,
  parts,
  run,
  locked = false,
  whenBusy,
}: {
  threadId: string | null;
  agent: ChatAgentRef | null;
  actsAs?: string | null;
  parts: AssistantMessagePart[];
  run: Pick<ModelRun, 'provider' | 'model'> | null;
  locked?: boolean;
  /** For a message added while it replies. */
  whenBusy?: WhenBusy;
}) => {
  const starts = actsAs ? { actsAs } : (agent ?? {});
  const chosen = actsAs ? null : run;

  return {
    ...(threadId ? { threadId } : starts),
    message: { parts },
    ...(whenBusy ? { whenBusy } : {}),
    ...(chosen && !locked ? { provider: chosen.provider } : {}),
    ...(chosen?.model && !locked ? { model: chosen.model } : {}),
  };
};
