import { AssistantArtifact, AssistantPageAction } from '@erxes/core-contract';

export type CardRow =
  | { kind: 'artifact'; key: string; artifact: AssistantArtifact }
  | { kind: 'pageAction'; key: string; action: AssistantPageAction };

/** The card a tool's result draws in the reply, for the tools whose result is a card. */
export const cardRowOf = (tool: string, key: string, output: unknown): CardRow | null => {
  if (tool === 'createArtifact') {
    const artifact = AssistantArtifact.safeParse(output).data;

    return artifact ? { kind: 'artifact', key, artifact } : null;
  }

  if (tool === 'showOnPage') {
    const action = AssistantPageAction.safeParse(output).data;

    return action ? { kind: 'pageAction', key, action } : null;
  }

  return null;
};
