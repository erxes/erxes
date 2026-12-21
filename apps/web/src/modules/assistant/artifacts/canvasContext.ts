import { createContext } from 'react';
import type { CanvasFile } from './ArtifactCanvas';

/** The page's canvas beside the chat: which file it shows, by its row key, and how to show one. */
export interface ArtifactCanvasControl {
  shown: string | null;
  show: (key: string) => void;
}

export const ArtifactCanvasContext = createContext<ArtifactCanvasControl | null>(null);

/** The conversation the files on screen came from: a report is published from it. */
export const ArtifactThreadContext = createContext<string | null>(null);

export const ChatArtifactsContext = createContext<readonly CanvasFile[]>([]);
