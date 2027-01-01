import { AssistantArtifact, AssistantPageAction } from '@erxes/core-contract';
import { MemoryNote } from '@erxes/core-contract/agentMemory';

export type CardRow =
  | { kind: 'artifact'; key: string; artifact: AssistantArtifact }
  | { kind: 'pageAction'; key: string; action: AssistantPageAction }
  | { kind: 'memory'; key: string; note: MemoryNote };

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

  if (tool === 'remember' || tool === 'forget') {
    const note = MemoryNote.safeParse(output).data;

    return note && note.content !== note.before ? { kind: 'memory', key, note } : null;
  }

  return null;
};
