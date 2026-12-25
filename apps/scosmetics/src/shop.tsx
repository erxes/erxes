import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { IconArrowLeft, IconShoppingBag, IconZoomIn } from '@tabler/icons-react';
import { Button } from 'erxes-ui/components/button';
import { Input } from 'erxes-ui/components/input';
import { brandById, brands, categoryById, displayPrice, eligible, inCategory, money, newest, offerPrice, productPath, related, source, stockLabel, stockState, visibleCategories, type Product, type ProductDetail } from './catalog';
import { Quantity, useStore } from './store';
import { ActionLink, Heading, Modal, PageIntro, Photo, TextLink } from './ui';

function Price({ price, from = false }: { price: ReturnType<typeof offerPrice>; from?: boolean }): ReactElement {
  return <div className="price">{price.original !== null && <del>{money(price.original)}</del>}
    <strong>{price.current === null ? 'Үнэ лавлах' : money(price.current) + (from ? '-с' : '')}</strong>
  </div>;
}

function Purchase({ product, clock, variant, onVariant }: {
  product: Product; clock: number; variant: number | null; onVariant: (id: number | null) => void;
}): ReactElement {
  const { dispatch } = useStore();
  const [quantity, setQuantity] = useState(product.minimum);
  const option = product.variants.find((item) => item.id === variant);
  const calculated = option ? offerPrice(option, clock) : displayPrice(product, clock);
  const stock = stockState(product, option);
  const ready = product.variants.length === 0 || option !== undefined;
  const maximum = stock === 'out' ? product.minimum : (option ?? product).stock ?? 999;
  return <>
    <Price price={calculated} from={!option && product.variants.length > 1} />
    <p className={`stock ${stock}`}>{stockLabel[stock]}</p>
    {product.variants.length > 0 && <label className="variant-field">{product.variants.flatMap((item) => item.options).find(({ title }) => title)?.title ?? 'Хувилбар'}
      <select value={variant ?? ''} onChange={(event) => {
        onVariant(event.target.value ? Number(event.target.value) : null);
        setQuantity(product.minimum);
      }}>
        <option value="">Хувилбар сонгох</option>
        {product.variants.map((item) => <option value={item.id} key={item.id}>
          {item.name || 'Хувилбар'}{item.sku ? ` · ${item.sku}` : ''}{eligible(product, item) ? '' : ' · Түр дууссан'}
        </option>)}
      </select>
    </label>}
    <div className="purchase-row">
      <Quantity value={quantity} minimum={product.minimum} maximum={maximum} change={setQuantity} />
      {calculated.current !== null && stock !== 'out' ?
        <Button className="action solid" variant="ghost" disabled={!ready} onClick={() => dispatch({
          type: 'add', line: { id: product.id, variant: option?.id ?? null, quantity },
        })}><IconShoppingBag size={18} stroke={1.6} /> Сагсанд нэмэх</Button> :
        <ActionLink href="/contact">Дэлгүүрээс лавлах</ActionLink>}
    </div>
  </>;
}

function QuickView({ product, clock, close }: { product: Product; clock: number; close: () => void }): ReactElement {
  const [variant, setVariant] = useState<number | null>(null);
  const image = product.variants.find((item) => item.id === variant)?.image ?? product.image;
  return <Modal title={product.name} close={close}><div className="quick-detail">
    <div className="detail-image"><Photo url={image} alt={product.name} large /></div>
    <div><p className="eyebrow">{brandById(product.brand)?.name}</p>
      <Purchase product={product} clock={clock} variant={variant} onVariant={setVariant} />
      <TextLink href={productPath(product)}>Дэлгэрэнгүй үзэх</TextLink>
    </div>
  </div></Modal>;
}

export function ProductCard({ product, clock }: { product: Product; clock: number }): ReactElement {
  const { dispatch } = useStore();
  const [quick, setQuick] = useState(false);
  const stock = stockState(product);
  const price = displayPrice(product, clock);
  const direct = stock !== 'out' && product.variants.length === 0 && price.current !== null;
  return <article className="product-card">
    <div className="product-media">
      <a href={productPath(product)} tabIndex={-1} aria-hidden="true"><Photo url={product.image} /></a>
      {price.original !== null && <span className="sale-tag">Хямдрал</span>}
      <Button className="quick-button" variant="ghost" onClick={() => setQuick(true)}>Товч үзэх</Button>
    </div>
    <div className="product-body">
      <p className="product-brand">{brandById(product.brand)?.name ?? categoryById(product.category)?.name ?? 'S cosmetics'}</p>
      <h3><a href={productPath(product)}>{product.name}</a></h3>
      <div className="product-foot"><div><Price price={price} from={product.variants.length > 1} /><p className={`stock ${stock}`}>{stockLabel[stock]}</p></div>
        {stock === 'out' || price.current === null ? <a href={productPath(product)} className="add-btn" aria-label={`${product.name} дэлгэрэнгүй`}>↗</a> :
          <Button className="add-btn" variant="ghost" aria-label={`${product.name} сагслах`} onClick={() => {
            if (direct) dispatch({ type: 'add', line: { id: product.id, variant: null, quantity: product.minimum } });
            else setQuick(true);
          }}><IconShoppingBag size={19} stroke={1.55} /></Button>}
      </div>
    </div>
    {quick && <QuickView product={product} clock={clock} close={() => setQuick(false)} />}
  </article>;
}

export function ProductGrid({ items, clock, className = '' }: { items: Product[]; clock: number; className?: string }): ReactElement {
  return <div className={`product-grid ${className}`}>{items.map((item) => <ProductCard key={item.id} product={item} clock={clock} />)}</div>;
}

const sortOptions = [
  ['new', 'Шинээр нэмэгдсэн'], ['popular', 'Борлуулалтаар'], ['low', 'Үнэ өсөхөөр'], ['high', 'Үнэ буурахаар'],
] as const;
interface Filter {
  q: string;
  brand: string;
  category: string;
  min: string;
  max: string;
  stock: boolean;
  sort: string;
}
const blank: Filter = { q: '', brand: '', category: '', min: '', max: '', stock: false, sort: 'new' };
const pageSize = 24;
const normalize = (value: string): string => value.normalize('NFKC').toLowerCase().trim();

function readQuery(params: URLSearchParams, category?: number): Filter {
  const brand = params.get('brand') ?? '';
  const categoryId = String(category ?? params.get('category') ?? '');
  const sort = params.get('sort') ?? 'new';
  const range = (key: string): string => {
    const value = params.get(key) ?? '';
    return /^\d{1,9}$/.test(value) ? value : '';
  };
  return {
    q: (params.get('q') ?? '').slice(0, 100),
    brand: brands.some(({ id }) => String(id) === brand) ? brand : '',
    category: visibleCategories.some(({ id }) => String(id) === categoryId) ? categoryId : '',
    min: range('min'), max: range('max'), stock: params.get('stock') === '1',
    sort: sortOptions.some(([id]) => id === sort) ? sort : 'new',
  };
}

function CatalogFilters({ filter, change }: { filter: Filter; change: (next: Partial<Filter>) => void }): ReactElement {
  return <div className="filter-bar">
    <label className="search-field">Бүтээгдэхүүн хайх<Input type="search" className="store-input" placeholder="Нэр, брэнд, кодоор хайх…" maxLength={100} value={filter.q} onChange={(event) => change({ q: event.target.value })} /></label>
    <label>Брэнд<select value={filter.brand} onChange={(event) => change({ brand: event.target.value })}><option value="">Бүгд</option>
      {brands.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>
    <label>Ангилал<select value={filter.category} onChange={(event) => change({ category: event.target.value })}><option value="">Бүгд</option>
      {visibleCategories.map(({ id, name, parent }) => <option key={id} value={id}>{parent ? '↳ ' : ''}{name}</option>)}</select></label>
    <label>Эрэмбэ<select value={filter.sort} onChange={(event) => change({ sort: event.target.value })}>
      {sortOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
    <label>Доод үнэ<Input className="store-input" type="number" min={0} step={1} value={filter.min} onChange={(event) => change({ min: event.target.value })} /></label>
    <label>Дээд үнэ<Input className="store-input" type="number" min={0} step={1} value={filter.max} onChange={(event) => change({ max: event.target.value })} /></label>
    <label className="stock-filter"><input type="checkbox" checked={filter.stock} onChange={(event) => change({ stock: event.target.checked })} /> Зөвхөн бэлэн</label>
  </div>;
}

export function Catalog({ clock, category, sale = false }: { clock: number; category?: number; sale?: boolean }): ReactElement {
  const [filter, setFilter] = useState<Filter>({ ...blank, category: category ? String(category) : '' });
  const [limit, setLimit] = useState(pageSize);
  useEffect((): (() => void) => {
    const sync = (): void => {
      setFilter(readQuery(new URLSearchParams(location.search), category));
      setLimit(pageSize);
    };
    sync();
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, [category]);
  const invalid = filter.min !== '' && filter.max !== '' && Number(filter.min) > Number(filter.max);
  const results = useMemo(() => {
    if (invalid) return [];
    const words = normalize(filter.q).split(/\s+/).filter(Boolean);
    const found = newest.flatMap((product) => {
      const price = displayPrice(product, clock);
      const name = normalize([product.name, product.sku, brandById(product.brand)?.name, categoryById(product.category)?.name,
        ...product.variants.flatMap(({ sku, name }) => [sku, name])].filter(Boolean).join(' '));
      if (!words.every((word) => name.includes(word)) ||
          (filter.brand && product.brand !== Number(filter.brand)) ||
          (filter.category && !inCategory(product, Number(filter.category))) ||
          (filter.stock && stockState(product) !== 'in') ||
          (sale && price.original === null) ||
          (filter.min && (price.current === null || price.current < Number(filter.min))) ||
          (filter.max && (price.current === null || price.current > Number(filter.max)))) return [];
      return [{ product, price: price.current }];
    });
    if (filter.sort === 'popular') found.sort((a, b) => b.product.verifiedOrders - a.product.verifiedOrders);
    if (filter.sort === 'low' || filter.sort === 'high') found.sort((a, b) => {
      if (a.price === null || b.price === null) return Number(a.price === null) - Number(b.price === null);
      return filter.sort === 'low' ? a.price - b.price : b.price - a.price;
    });
    return found.map(({ product }) => product);
  }, [filter, invalid, sale, clock]);
  function change(update: Partial<Filter>): void {
    const next = { ...filter, ...update };
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(next)) {
      if (value === true) query.set(key, '1');
      if (typeof value === 'string' && value.trim() && (key !== 'sort' || value !== 'new')) query.set(key, value.trim());
    }
    history.replaceState(null, '', (sale ? '/saled-products' : '/products') + (query.size ? '?' + query : ''));
    setFilter(next);
    setLimit(pageSize);
  }
  const heading = filter.brand ? brandById(Number(filter.brand))?.name : filter.category ? categoryById(Number(filter.category))?.name : undefined;
  return <><PageIntro label="S cosmetics" title={sale ? 'Тусгай санал' : heading ?? 'Бүтээгдэхүүн'} />
    <section className="wrap section catalog"><CatalogFilters filter={filter} change={change} />
      <div className="filter-meta"><p aria-live="polite">{results.length} бүтээгдэхүүн</p>
        <Button variant="ghost" className="clear-button" onClick={() => change(blank)}>Шүүлт арилгах</Button></div>
      {invalid && <p role="alert">Дээд үнэ нь доод үнээс бага байж болохгүй.</p>}
      {results.length ? <ProductGrid items={results.slice(0, limit)} clock={clock} /> : <div className="empty">
        <h2>{sale ? 'Одоогоор идэвхтэй хямдрал алга.' : 'Бүтээгдэхүүн олдсонгүй.'}</h2><ActionLink href="/products">Бүх бүтээгдэхүүн</ActionLink></div>}
      {results.length > limit && <div className="load-more"><Button variant="ghost" className="action line" onClick={() => setLimit((value) => value + pageSize)}>Дараагийн бүтээгдэхүүн үзэх</Button></div>}
    </section>
  </>;
}

export function ProductPage({ product, detail, clock }: { product: Product; detail?: ProductDetail; clock: number }): ReactElement {
  const [variant, setVariant] = useState<number | null>(null);
  const [selected, setSelected] = useState<string>();
  const [zoom, setZoom] = useState(false);
  const option = product.variants.find(({ id }) => id === variant);
  const image = selected ?? option?.image ?? product.image;
  const gallery = [...new Set([option?.image, ...(detail?.images ?? [product.image])].filter((value): value is string => !!value))];
  const brand = brandById(product.brand);
  const recommendations = related(product);
  return <>
    <section className="wrap section detail">
      <a className="back-link" href="/products"><IconArrowLeft size={17} /> Бүтээгдэхүүн</a>
      <div className="detail-grid">
        <div><div className="detail-image"><Photo key={image} url={image} alt={product.name} large eager />
          {image && <Button variant="ghost" className="icon-btn zoom-btn" onClick={() => setZoom(true)} aria-label="Зураг томруулах"><IconZoomIn size={23} stroke={1.5} /></Button>}</div>
          {gallery.length > 1 && <div className="thumbnails">{gallery.map((url, index) => <Button key={url} variant="ghost" className="thumb" aria-label={`Зураг ${index + 1}`} aria-pressed={url === image} onClick={() => setSelected(url)}><Photo url={url} /></Button>)}</div>}
        </div>
        <div className="detail-copy">
          {brand && <a className="eyebrow" href={`/products?brand=${brand.id}`}>{brand.name}</a>}
          <h1>{product.name}</h1>
          <Purchase product={product} clock={clock} variant={variant} onVariant={(id) => { setVariant(id); setSelected(undefined); }} />
          {product.sku && <p className="product-code">Барааны код · {product.sku}</p>}
          <div className="description"><h2>Бүтээгдэхүүний мэдээлэл</h2>
            <p>{detail?.description || 'Дэлгэрэнгүй мэдээллийг дэлгүүрээс лавлана уу.'}</p>
            {detail?.extraDescription && <p>{detail.extraDescription}</p>}
            {detail && detail.specs.length > 0 && <dl className="specs">{detail.specs.map(({ label, value }, i) => <div key={i}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
            <TextLink href={source + productPath(product)}>Эх каталог</TextLink>
          </div>
        </div>
      </div>
    </section>
    {zoom && <Modal title={product.name} close={() => setZoom(false)}><div className="zoom-image"><Photo url={image} alt={product.name} large /></div></Modal>}
    {detail && detail.reviews.length > 0 && <section className="section wrap"><Heading title="Хэрэглэгчдийн сэтгэгдэл" />{detail.reviews.map(({ body, rating }, index) => <blockquote key={index}><strong>{rating}/5</strong><p>{body}</p></blockquote>)}</section>}
    {recommendations.length > 0 && <section className="section wrap related"><Heading title={brand ? `${brand.name} брэндээс` : 'Холбоотой бүтээгдэхүүн'} /><ProductGrid items={recommendations} clock={clock} /></section>}
  </>;
}
