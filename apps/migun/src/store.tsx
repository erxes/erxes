import { createContext, useCallback, useContext, useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { IconMinus, IconPlus } from '@tabler/icons-react';
import { Button } from 'erxes-ui/components/button';
import { available, getProduct, sizes, type Product, type Variant } from './catalog';

export interface Line {
  id: number;
  variant: number | null;
  size: string | null;
  quantity: number;
}

interface Store {
  lines: Line[];
  saved: number[];
  recent: number[];
  count: number;
  message: string;
  add: (id: number, variant: number | null, quantity: number, size?: string | null) => void;
  setQuantity: (line: Line, quantity: number) => void;
  remove: (line: Line) => void;
  toggle: (id: number) => void;
  view: (id: number) => void;
}

const StoreContext = createContext<Store | null>(null);
const sameLine = (a: Line, b: Line): boolean => a.id === b.id && a.variant === b.variant && a.size === b.size;

export function findLine(line: Line): { product: Product; option: Product | Variant } | null {
  const product = getProduct(line.id);
  if (!product) return null;
  const option = product.variants.length ? product.variants.find((variant) => variant.id === line.variant) : product;
  const knownSizes = sizes(product);
  if (knownSizes.length ? !line.size || !knownSizes.includes(line.size) : line.size !== null) return null;
  return option && option.price !== null ? { product, option } : null;
}

function readCart(value: unknown): Line[] {
  if (!Array.isArray(value)) return [];
  const lines: Line[] = [];
  for (const item of value) {
    if (typeof item !== 'object' || item === null || !('id' in item) || !('variant' in item) || !('quantity' in item)) continue;
    const { id, variant, quantity } = item;
    const size = 'size' in item && typeof item.size === 'string' ? item.size : null;
    if (typeof id !== 'number' || (variant !== null && typeof variant !== 'number') || typeof quantity !== 'number' || !Number.isSafeInteger(quantity)) continue;
    const line: Line = { id, variant, size, quantity };
    const catalog = findLine(line);
    if (!catalog || quantity < catalog.product.minimum || lines.some((current) => sameLine(current, line))) continue;
    lines.push(line);
  }
  return lines;
}

function readIds(value: unknown): number[] {
  return Array.isArray(value) ? [...new Set(value.filter((id): id is number => typeof id === 'number' && Boolean(getProduct(id))))] : [];
}

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem('migun-' + key) ?? '[]');
  } catch {
    return [];
  }
}

function persist(key: string, value: unknown): void {
  try {
    localStorage.setItem('migun-' + key, JSON.stringify(value));
  } catch {
    // The current page remains usable when browser storage is disabled.
  }
}

export function StoreProvider({ children }: { children: ReactNode }): ReactElement {
  const [lines, setLines] = useState<Line[]>([]);
  const [saved, setSaved] = useState<number[]>([]);
  const [recent, setRecent] = useState<number[]>([]);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    setLines(readCart(read('cart')));
    setSaved(readIds(read('wishlist')));
    setRecent(readIds(read('recent')));
    setReady(true);
  }, []);
  useEffect(() => {
    if (ready) persist('cart', lines);
  }, [lines, ready]);
  useEffect(() => {
    if (ready) persist('wishlist', saved);
  }, [saved, ready]);
  useEffect(() => {
    if (ready) persist('recent', recent);
  }, [recent, ready]);
  useEffect((): (() => void) | undefined => {
    if (!message) return;
    const timeout = window.setTimeout(() => setMessage(''), 3500);
    return () => window.clearTimeout(timeout);
  }, [message]);

  const view = useCallback((id: number): void => {
    if (ready) setRecent((items) => items[0] === id ? items : [id, ...items.filter((item) => item !== id)].slice(0, 12));
  }, [ready]);

  const store: Store = {
    lines,
    saved,
    recent,
    count: lines.reduce((sum, line) => sum + line.quantity, 0),
    message,
    add(id, variant, quantity, size = null): void {
      const current = lines.find((line) => line.id === id && line.variant === variant && line.size === size);
      const next = { id, variant, size, quantity: (current?.quantity ?? 0) + quantity };
      const catalog = findLine(next);
      if (!catalog || !available(catalog.product, catalog.option) ||
          next.quantity < catalog.product.minimum || next.quantity > (catalog.option.stock ?? 999)) {
        setMessage('Сонгосон тоо хэмжээ нөөцөөс хэтэрсэн байна.');
        return;
      }
      setLines((items) => [...items.filter((line) => !sameLine(line, next)), next]);
      setMessage('Сагсанд нэмлээ.');
    },
    setQuantity(line, quantity): void {
      const catalog = findLine(line);
      if (!catalog || quantity < catalog.product.minimum) return;
      if (quantity > (catalog.option.stock ?? 999) && quantity >= line.quantity) return;
      setLines((items) => items.map((item) => sameLine(item, line) ? { ...item, quantity } : item));
    },
    remove(line): void {
      setLines((items) => items.filter((item) => !sameLine(item, line)));
      setMessage('Сагснаас хаслаа.');
    },
    toggle(id): void {
      setSaved((items) => items.includes(id) ? items.filter((item) => item !== id) : [id, ...items]);
    },
    view,
  };
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error('StoreProvider is required');
  return store;
}

export function Quantity({ value, minimum, maximum, change }: {
  value: number; minimum: number; maximum: number; change: (value: number) => void;
}): ReactElement {
  return <div className="quantity" aria-label="Тоо ширхэг">
    <Button variant="ghost" type="button" className="qty-button" aria-label="Тоо хасах" disabled={value <= minimum} onClick={() => change(value - 1)}><IconMinus size={16} /></Button>
    <output aria-live="polite">{value}</output>
    <Button variant="ghost" type="button" className="qty-button" aria-label="Тоо нэмэх" disabled={value >= maximum} onClick={() => change(value + 1)}><IconPlus size={16} /></Button>
  </div>;
}