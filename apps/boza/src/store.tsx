import { createContext, useContext, useEffect, useReducer, type Dispatch, type ReactElement, type ReactNode } from 'react';
import { IconMinus, IconPlus } from '@tabler/icons-react';
import { Button } from 'erxes-ui/components/button';
import { productById, purchasable } from './catalog';

export interface Line {
  id: number;
  quantity: number;
}

type State = { lines: Line[]; message: string; ready: boolean };
type Action =
  | { type: 'load'; lines: Line[] }
  | { type: 'add'; id: number; quantity: number }
  | { type: 'quantity'; id: number; quantity: number }
  | { type: 'remove'; id: number }
  | { type: 'dismiss' };

const storage = 'boza-cart';
const empty: State = { lines: [], message: '', ready: false };
const Store = createContext<{ state: State; dispatch: Dispatch<Action> } | null>(null);

export const count = (lines: Line[]): number => lines.reduce((total, { quantity }) => total + quantity, 0);

function restore(): Line[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storage) ?? '[]');
    if (!Array.isArray(value)) return [];
    const lines: Line[] = [];
    for (const row of value) {
      if (!row || typeof row !== 'object' || !('id' in row) || !('quantity' in row)) continue;
      const { id, quantity } = row;
      if (typeof id !== 'number' || typeof quantity !== 'number' || !Number.isSafeInteger(quantity) || quantity <= 0) continue;
      if (!productById(id) || lines.some((line) => line.id === id)) continue;
      lines.push({ id, quantity });
    }
    return lines;
  } catch {
    return [];
  }
}

function update(state: State, action: Action): State {
  if (action.type === 'load') return { ...state, lines: action.lines, ready: true };
  if (action.type === 'dismiss') return { ...state, message: '' };
  if (action.type === 'remove') return { ...state, lines: state.lines.filter(({ id }) => id !== action.id), message: 'Сагснаас хаслаа.' };
  const product = productById(action.id);
  if (!product || !purchasable(product)) return { ...state, message: 'Бүтээгдэхүүнийг лавлана уу.' };
  const current = state.lines.find(({ id }) => id === action.id);
  const quantity = action.type === 'add' ? (current?.quantity ?? 0) + action.quantity : action.quantity;
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > (product.stock ?? 999)) {
    return { ...state, message: 'Сонгосон тоо хэмжээ нөөцөөс хэтэрсэн байна.' };
  }
  const lines = current ? state.lines.map((line) => line.id === action.id ? { ...line, quantity } : line) : [...state.lines, { id: action.id, quantity }];
  return { ...state, lines, message: action.type === 'add' ? 'Сагсанд нэмлээ.' : '' };
}

export function StoreProvider({ children }: { children: ReactNode }): ReactElement {
  const [state, dispatch] = useReducer(update, empty);
  useEffect((): void => { dispatch({ type: 'load', lines: restore() }); }, []);
  useEffect((): void => {
    if (!state.ready) return;
    try {
      localStorage.setItem(storage, JSON.stringify(state.lines));
    } catch {
      // The current cart remains available when browser storage is disabled.
    }
  }, [state.lines, state.ready]);
  useEffect((): (() => void) | undefined => {
    if (!state.message) return;
    const timeout = window.setTimeout(() => dispatch({ type: 'dismiss' }), 3500);
    return () => window.clearTimeout(timeout);
  }, [state.message]);
  return <Store.Provider value={{ state, dispatch }}>{children}</Store.Provider>;
}

export function useStore(): { state: State; dispatch: Dispatch<Action> } {
  const context = useContext(Store);
  if (!context) throw new Error('BOZA cart provider is missing');
  return context;
}

export function Quantity({ value, maximum, change }: { value: number; maximum: number; change: (value: number) => void }): ReactElement {
  return <div className="quantity" aria-label="Тоо ширхэг">
    <Button type="button" variant="ghost" aria-label="Тоо хасах" disabled={value <= 1} onClick={() => change(value - 1)}><IconMinus size={16} /></Button>
    <output aria-live="polite">{value}</output>
    <Button type="button" variant="ghost" aria-label="Тоо нэмэх" disabled={value >= maximum} onClick={() => change(value + 1)}><IconPlus size={16} /></Button>
  </div>;
}
