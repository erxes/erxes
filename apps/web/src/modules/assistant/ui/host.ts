import { createContext, use } from 'react';
import type { Attachments } from '../useAttachments';

export interface UiStage {
  plan: HTMLElement | null;
  files: Attachments;
}

export interface UiHost {
  live: boolean;
  working: boolean;
  press: (label: string) => void;
  ask: (text: string) => void;
  stage: UiStage | null;
}

export const UiHostContext = createContext<UiHost>({
  live: false,
  working: false,
  press: () => undefined,
  ask: () => undefined,
  stage: null,
});

export const useUiHost = () => use(UiHostContext);
