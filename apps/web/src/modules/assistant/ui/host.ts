import { createContext, use } from 'react';

export interface UiHost {
  live: boolean;
  working: boolean;
  press: (label: string) => void;
  ask: (text: string) => void;
}

export const UiHostContext = createContext<UiHost>({
  live: false,
  working: false,
  press: () => undefined,
  ask: () => undefined,
});

export const useUiHost = () => use(UiHostContext);
