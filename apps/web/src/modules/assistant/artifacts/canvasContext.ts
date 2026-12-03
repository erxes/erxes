import { createContext } from 'react';

/** The page's canvas beside the chat: which file it shows, by its row key, and how to show one. */
export interface ArtifactCanvasControl {
  shown: string | null;
  show: (key: string) => void;
}

export const ArtifactCanvasContext = createContext<ArtifactCanvasControl | null>(null);
