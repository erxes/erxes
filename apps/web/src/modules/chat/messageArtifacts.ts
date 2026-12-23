import type { ChatMessage } from '@erxes/core-contract';
import type { CanvasFile } from '~/modules/assistant/artifacts/ArtifactCanvas';

/** The files made with a message's answer, each with the key that opens it. */
export const filesOf = ({ id, artifacts }: Pick<ChatMessage, 'id' | 'artifacts'>): CanvasFile[] =>
  artifacts.map((artifact, index) => ({ key: `${id}:${index}`, artifact }));

export const messageOfFile = (key: string) => key.slice(0, key.lastIndexOf(':'));
