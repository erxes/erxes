import { createContext, useContext, useEffect, useReducer, type Dispatch, type ReactElement, type ReactNode } from 'react';
import { IconMinus, IconPlus } from '@tabler/icons-react';
import { Button } from 'erxes-ui/components/button';
import { eligible, productById, type Offer, type Product } from './catalog';

export interface Line {
  id: number;
  variant: number | null;
  quantity: number;
}

type State = { lines: Line[]; message: string; ready: boolean };
type Action =
  | { type: 'load'; lines: Line[] }
  | { type: 'add' | 'quantity'; line: Line }
  | { type: 'remove'; line: Line }
  | { type: 'dismiss' };

const storage = 'scosmetics-cart';
const empty: State = { lines: [], message: '', ready: false };
const Store = createContext<{ state: State; dispatch: Dispatch<Action> } | null>(null);
const matches = (left: Line, right: Line): boolean => left.id === right.id && left.variant === right.variant;

export function resolveLine(line: Line): { product: Product; offer: Offer } | null {
  const product = productById(line.id);
  if (!product) return null;
  const offer = product.variants.length ? product.variants.find((item) => item.id === line.variant) : product;
  return offer ? { product, offer } : null;
}

function restore(): Line[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storage) ?? '[]');
    if (!Array.isArray(value)) return [];
    const lines: Line[] = [];
    for (const row of value) {
      if (!row || typeof row !== 'object' || !('id' in row) || !('quantity' in row) || !('variant' in row)) continue;
      const { id, quantity, variant } = row;
      if (typeof id !== 'number' || typeof quantity !== 'number' || !Number.isSafeInteger(quantity) || quantity <= 0 ||
          !(variant === null || typeof variant === 'number')) continue;
      const line = { id, quantity, variant };
      if (!resolveLine(line) || lines.some((entry) => matches(entry, line))) continue;
      lines.push(line);
    }
    return lines;
  } catch {
    return [];
  }
}

function update(state: State, action: Action): State {
  if (action.type === 'load') return { ...state, lines: action.lines, ready: true };
  if (action.type === 'dismiss') return { ...state, message: '' };
  if (action.type === 'remove') return { ...state, lines: state.lines.filter((entry) => !matches(entry, action.line)), message: 'Сагснаас хаслаа.' };
  const entry = resolveLine(action.line);
  if (!entry || !eligible(entry.product, entry.offer) || entry.offer.price === null) return { ...state, message: 'Бүтээгдэхүүнийг лавлана уу.' };
  const current = state.lines.find((line) => matches(line, action.line));
  const quantity = action.type === 'add' ? (current?.quantity ?? 0) + action.line.quantity : action.line.quantity;
  if (!Number.isSafeInteger(quantity) || quantity < entry.product.minimum || quantity > (entry.offer.stock ?? 999)) {
    return { ...state, message: 'Сонгосон тоо хэмжээ нөөцөөс хэтэрсэн байна.' };
  }
  const lines = current ? state.lines.map((line) => matches(line, action.line) ? { ...line, quantity } : line) : [...state.lines, { ...action.line, quantity }];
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
  if (!context) throw new Error('S cosmetics cart provider is missing');
  return context;
}

export function Quantity({ value, minimum, maximum, change }: {
  value: number; minimum: number; maximum: number; change: (value: number) => void;
}): ReactElement {
  return <div className="quantity" aria-label="Тоо ширхэг">
    <Button type="button" variant="ghost" aria-label="Тоо хасах" disabled={value <= minimum} onClick={() => change(value - 1)}><IconMinus size={16} /></Button>
    <output aria-live="polite">{value}</output>
    <Button type="button" variant="ghost" aria-label="Тоо нэмэх" disabled={value >= maximum} onClick={() => change(value + 1)}><IconPlus size={16} /></Button>
  </div>;
}
