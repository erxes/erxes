import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { IconArrowLeft, IconArrowRight, IconHeart, IconSearch, IconShoppingBag, IconZoomIn } from '@tabler/icons-react';
import { Button } from 'erxes-ui/components/button';
import { Input } from 'erxes-ui/components/input';
import { available, bestsellerIds, catalogColors, catalogSizes, categoryName, colors, getProduct, inCategory, isColor, listingPrice, money, origin, populatedCategories, productPath, products, publicPrice, quotePath, relatedProducts, sizes, stockLabel, stockState, type Product } from './catalog';
import { Quantity, useStore } from './store';
import { ActionLink, Heading, Modal, PageIntro, Photo, TextLink } from './ui';

export function PriceDisplay({ price, from = false }: { price: ReturnType<typeof publicPrice>; from?: boolean }): ReactElement {
  return <div className="price">{price.original !== null && <del>{money(price.original)}</del>}
    <strong>{price.current === null ? 'Үнэ лавлах' : `${money(price.current)}${from ? '-с' : ''}`}</strong>
  </div>;
}

function WishlistButton({ product, label = false }: { product: Product; label?: boolean }): ReactElement {
  const { saved, toggle } = useStore();
  const active = saved.includes(product.id);
  return <Button variant="ghost" className={label ? 'action line' : 'icon-btn wishlist-btn'} aria-label={active ? 'Хадгалсан бараанаас хасах' : 'Хадгалах'} aria-pressed={active} onClick={() => toggle(product.id)}>
    <IconHeart size={20} stroke={1.5} fill={active ? 'currentColor' : 'none'} />{label && (active ? 'Хадгалсан' : 'Хадгалах')}
  </Button>;
}

export function ProductCard({ product, clock }: { product: Product; clock: number }): ReactElement {
  const { add } = useStore();
  const [quick, setQuick] = useState(false);
  const price = listingPrice(product, clock);
  const availableSizes = sizes(product);
  const availableColors = colors(product);
  const status = stockState(product);
  const badge = price.original !== null ? 'SALE' : product.featured ? 'ОНЦЛОХ' : bestsellerIds.slice(0, 8).includes(product.id) ? 'ЭРЭЛТТЭЙ' : null;
  const direct = status !== 'out' && !product.variants.length && availableSizes.length === 0 && price.current !== null;
  return <article className="product-card">
    <div className="product-media">
      <a href={productPath(product)} tabIndex={-1} aria-hidden="true"><Photo url={product.images[0]} />{product.images[1] && <Photo url={product.images[1]} className="product-alt" />}</a>
      {badge && <span className="badge">{badge}</span>}
      <WishlistButton product={product} />
      <Button variant="ghost" className="quick-btn" onClick={() => setQuick(true)}>Товч үзэх</Button>
    </div>
    <div className="product-body">
      <p className="product-collection">{categoryName(product)}</p>
      <a className="product-name" href={productPath(product)}>{product.name}</a>
      {product.sku && <p className="product-code">{product.sku}</p>}
      {availableSizes.length > 0 && <p className="product-options">{availableSizes.join(" · ")}</p>}
      {availableColors.length > 0 && <p className="product-options">{availableColors.join(" · ")}</p>}
      <div className="product-foot"><div><PriceDisplay price={price} from={product.variants.length > 1} />
        <span className={`stock ${status}`}>{stockLabel[status]}</span></div>
        {direct ? <Button variant="ghost" className="add-btn" aria-label={`${product.name} сагслах`} onClick={() => add(product.id, null, product.minimum)}><IconShoppingBag size={18} stroke={1.6} /></Button> :
          <a className="add-btn" aria-label={`${product.name} дэлгэрэнгүй`} href={productPath(product)}><IconArrowRight size={18} /></a>}
      </div>
    </div>
    {quick && <Modal title={product.name} close={() => setQuick(false)}>
      <div className="quick-detail"><div className="detail-image"><Photo url={product.images[0]} alt={product.name} large /></div>
        <div><Purchase product={product} clock={clock} /><TextLink href={productPath(product)}>Дэлгэрэнгүй үзэх</TextLink></div></div>
    </Modal>}
  </article>;
}

export function ProductGrid({ items, clock }: { items: Product[]; clock: number }): ReactElement {
  return <div className="product-grid">{items.map((product) => <ProductCard key={product.id} product={product} clock={clock} />)}</div>;
}

const sortOptions = [
  ['new', 'Шинээр нэмэгдсэн'], ['popular', 'Эрэлттэй'], ['low', 'Үнэ өсөхөөр'], ['high', 'Үнэ буурахаар'],
] as const;

interface Filters {
  q: string;
  category: string;
  size: string;
  color: string;
  min: string;
  max: string;
  stock: boolean;
  sort: string;
}

const blank: Filters = { q: '', category: '', size: '', color: '', min: '', max: '', stock: false, sort: 'new' };
const pageSize = 24;

function readFilters(params: URLSearchParams): Filters {
  const category = params.get('category') ?? '';
  const size = params.get('size') ?? '';
  const color = params.get('color') ?? '';
  const sort = params.get('sort') ?? 'new';
  const range = (key: string): string => {
    const value = params.get(key) ?? '';
    return /^\d{1,9}$/.test(value) ? value : '';
  };
  return {
    q: (params.get('q') ?? '').slice(0, 100),
    category: populatedCategories.some(({ id }) => String(id) === category) ? category : '',
    size: catalogSizes.includes(size) ? size : '',
    color: catalogColors.includes(color) ? color : '',
    min: range('min'), max: range('max'), stock: params.get('stock') === '1',
    sort: sortOptions.some(([id]) => id === sort) ? sort : 'new',
  };
}

function updateQuery(filters: Filters): void {
  const query = new URLSearchParams();
  if (filters.stock) query.set('stock', '1');
  for (const [key, value] of Object.entries(filters)) {
    if (typeof value !== 'string' || !value.trim() || (key === 'sort' && value === 'new')) continue;
    query.set(key, value.trim());
  }
  window.history.replaceState(null, '', location.pathname + (query.size ? `?${query}` : '') + location.hash);
}

function CatalogFilters({ filters, change }: {
  filters: Filters; change: (update: Partial<Filters>) => void;
}): ReactElement {
  return <div className="filters">
    <div className="filter-fields">
      <label className="search-field">Бараа хайх<span><IconSearch size={18} /><Input className="store-input" aria-label="Бараа хайх" type="search" placeholder="Нэр, код, ангиллаар…" value={filters.q} maxLength={100} onChange={(event) => change({ q: event.target.value })} /></span></label>
      <label>Ангилал<select value={filters.category} onChange={(event) => change({ category: event.target.value })}>
        <option value="">Бүгд</option>{populatedCategories.map(({ id, name, parent }) => <option value={id} key={id}>{parent ? '↳ ' : ''}{name}</option>)}
      </select></label>
      <label>Размер<select value={filters.size} onChange={(event) => change({ size: event.target.value })}>
        <option value="">Бүгд</option>{catalogSizes.map((size) => <option value={size} key={size}>{size}</option>)}
      </select></label>
      <label>Өнгө<select value={filters.color} onChange={(event) => change({ color: event.target.value })}>
        <option value="">Бүгд</option>{catalogColors.map((color) => <option value={color} key={color}>{color}</option>)}
      </select></label>
      <label>Эрэмбэ<select value={filters.sort} onChange={(event) => change({ sort: event.target.value })}>
        {sortOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select></label>
    </div>
    <div className="filter-more">
      <label>Доод үнэ (₮)<Input className="store-input" type="number" min={0} step={1} placeholder="0" value={filters.min} onChange={(event) => change({ min: event.target.value })} /></label>
      <label>Дээд үнэ (₮)<Input className="store-input" type="number" min={0} step={1} placeholder="₮" value={filters.max} onChange={(event) => change({ max: event.target.value })} /></label>
      <label className="stock-filter"><input type="checkbox" checked={filters.stock} onChange={(event) => change({ stock: event.target.checked })} /> Зөвхөн нөөцтэй</label>
    </div>
  </div>;
}

export function CatalogPage({ clock, sale = false, embedded = false }: {
  clock: number; sale?: boolean; embedded?: boolean;
}): ReactElement {
  const [filters, setFilters] = useState<Filters>(blank);
  const [limit, setLimit] = useState(pageSize);
  useEffect((): (() => void) => {
    const sync = (): void => {
      setFilters(readFilters(new URLSearchParams(location.search)));
      setLimit(pageSize);
    };
    sync();
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);

  const invalidRange = filters.min !== '' && filters.max !== '' && Number(filters.min) > Number(filters.max);
  const matches = useMemo(() => {
    if (invalidRange) return [];
    const words = filters.q.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const found = products.filter((p) => {
      const price = listingPrice(p, clock);
      const tags = populatedCategories.filter(({ id }) => inCategory(p, id)).map(({ name }) => name).join(' ');
      const searchable = `${p.name} ${p.sku ?? ''} ${categoryName(p)} ${tags}`.toLocaleLowerCase();
      return words.every((word) => searchable.includes(word)) &&
        (!filters.category || inCategory(p, Number(filters.category))) &&
        (!filters.size || sizes(p).includes(filters.size)) &&
        (!filters.color || colors(p).includes(filters.color)) &&
        (!filters.stock || stockState(p) === 'in') &&
        (!sale || price.original !== null) &&
        (!filters.min || (price.current !== null && price.current >= Number(filters.min))) &&
        (!filters.max || (price.current !== null && price.current <= Number(filters.max)));
    });
    if (filters.sort === 'new') found.sort((a, b) => Date.parse(b.created) - Date.parse(a.created) || b.id - a.id);
    if (filters.sort === 'popular') found.sort((a, b) => {
      const rank = (id: number): number => bestsellerIds.includes(id) ? bestsellerIds.indexOf(id) : bestsellerIds.length;
      return rank(a.id) - rank(b.id);
    });
    if (filters.sort === 'low' || filters.sort === 'high') found.sort((a, b) => {
      const first = listingPrice(a, clock).current;
      const second = listingPrice(b, clock).current;
      if (first === null || second === null) return Number(first === null) - Number(second === null);
      return filters.sort === 'low' ? first - second : second - first;
    });
    return found;
  }, [filters, invalidRange, sale, clock]);

  function change(update: Partial<Filters>): void {
    const next = { ...filters, ...update };
    setFilters(next);
    setLimit(pageSize);
    updateQuery(next);
  }
  return <>
    {!embedded && <PageIntro label="MIGUN" title={sale ? 'Хямдрал' : 'Бүх бүтээгдэхүүн'} />}
    <section className={`section catalog${embedded ? ' catalog-home' : ''}`} id="products"><div className="wrap">
      {embedded && <Heading label="MIGUN COLLECTION" title="Бүх бүтээгдэхүүн" action={<TextLink href="/products">Бүтэн каталог</TextLink>} />}
      <CatalogFilters filters={filters} change={change} />
      <div className="filter-meta"><p aria-live="polite">{matches.length} бүтээгдэхүүн</p>
        <Button variant="ghost" className="plain-btn" onClick={() => change(blank)}>Шүүлт арилгах</Button></div>
      {invalidRange && <p role="alert" className="out">Дээд үнэ нь доод үнээс бага байж болохгүй.</p>}
      {matches.length ? <ProductGrid items={matches.slice(0, limit)} clock={clock} /> :
        <div className="empty"><IconSearch size={34} /><h2>{sale ? 'Одоогоор идэвхтэй хямдрал байхгүй байна' : 'Бүтээгдэхүүн олдсонгүй'}</h2><ActionLink href="/products">Бүх бүтээгдэхүүн</ActionLink></div>}
      {matches.length > limit && <div className="load-more"><Button variant="ghost" className="action line" onClick={() => setLimit((value) => value + pageSize)}>Дахин {Math.min(pageSize, matches.length - limit)} бүтээгдэхүүн үзэх <IconArrowRight size={16} /></Button></div>}
    </div></section>
  </>;
}

function Purchase({ product, clock, variant, onVariant }: {
  product: Product; clock: number; variant?: number; onVariant?: (id: number) => void;
}): ReactElement {
  const { add } = useStore();
  const [selected, setSelected] = useState(-1);
  const [size, setSize] = useState('');
  const [quantity, setQuantity] = useState(product.minimum);
  const sizeChoices = sizes(product);
  const option = product.variants.find(({ id }) => id === (variant ?? selected));
  const price = option ? publicPrice(option, clock) : listingPrice(product, clock);
  const state = option ? available(product, option) ? option.stock === null ? 'unknown' : 'in' : 'out' : stockState(product);
  const ready = (!product.variants.length || Boolean(option)) && (!sizeChoices.length || Boolean(size));
  const maximum = state !== 'out' ? (option ?? product).stock ?? 999 : 999;
  const colorVariants = product.variants.every((item) => item.options.length === 1 && isColor(item.options[0].title));

  return <>
    <PriceDisplay price={price} from={!option && product.variants.length > 1} />
    <p className={`stock ${state}`}>{stockLabel[state]}</p>
    {sizeChoices.length > 0 && <label className="variant-field">Размер<select value={size} onChange={(event) => setSize(event.target.value)}>
      <option value="">Размер сонгох</option>{sizeChoices.map((choice) => <option value={choice} key={choice}>{choice}</option>)}
    </select><small>Размерыг захиалга баталгаажуулахдаа лавлана.</small></label>}
    {product.variants.length > 0 && <label className="variant-field">{colorVariants ? 'Өнгө' : 'Хувилбар'}<select value={variant ?? selected} onChange={(event) => {
      const id = Number(event.target.value);
      setSelected(id); setQuantity(product.minimum); onVariant?.(id);
    }}><option value={-1}>{colorVariants ? 'Өнгө сонгох' : 'Хувилбар сонгох'}</option>
      {product.variants.map((item) => {
        const amount = publicPrice(item, clock).current;
        return <option value={item.id} key={item.id}>{item.name}{amount === null ? '' : ` · ${money(amount)}`}{available(product, item) ? '' : ' · Түр дууссан'}</option>;
      })}</select></label>}
    <div className="purchase-row">
      <Quantity value={quantity} minimum={product.minimum} maximum={maximum} change={setQuantity} />
      {price.current !== null && state !== 'out' ?
        <Button variant="ghost" className="action solid" disabled={!ready} onClick={() => add(product.id, option?.id ?? null, quantity, size || null)}><IconShoppingBag size={18} /> Сагсанд нэмэх</Button> :
        <ActionLink href={quotePath(product, quantity, size, option)}>Үнийн санал авах <IconArrowRight size={17} /></ActionLink>}
    </div>
    {price.current !== null && state !== 'out' && <TextLink href={quotePath(product, quantity, size, option)}>Захиалгат хувцсаар лавлах</TextLink>}
  </>;
}

export function RecentProducts({ clock, exclude }: { clock: number; exclude?: number }): ReactElement | null {
  const { recent } = useStore();
  const items = recent.flatMap((id) => {
    const product = getProduct(id);
    return product && id !== exclude ? [product] : [];
  }).slice(0, 4);
  return items.length > 0 ? <section className="wrap section"><Heading label="MIGUN" title="Сүүлд үзсэн" /><ProductGrid items={items} clock={clock} /></section> : null;
}

export function ProductPage({ product, clock }: { product: Product; clock: number }): ReactElement {
  const [photo, setPhoto] = useState<string>();
  const [variant, setVariant] = useState(-1);
  const [zoom, setZoom] = useState(false);
  const { view } = useStore();
  useEffect(() => { view(product.id); }, [view, product.id]);
  const option = product.variants.find(({ id }) => id === variant);
  const image = photo ?? option?.image ?? product.images[0];
  const images = [...new Set([...(option?.image ? [option.image] : []), ...product.images])];
  const related = relatedProducts(product);
  return <>
    <div className="wrap section detail">
      <nav className="crumbs" aria-label="Одоогийн зам"><a href="/products"><IconArrowLeft size={17} /> Бүтээгдэхүүн</a><span>{categoryName(product)}</span></nav>
      <div className="detail-grid">
        <div className="gallery">
          <div className="detail-image">
            <Photo url={image} alt={product.name} large eager />
            {image && <Button variant="ghost" className="icon-btn zoom-btn" onClick={() => setZoom(true)} aria-label="Зураг томруулах"><IconZoomIn size={23} stroke={1.5} /></Button>}
          </div>
          {images.length > 1 && <div className="thumbnails">{images.map((url, index) => <Button variant="ghost" key={url} className="thumb" aria-label={`Зураг ${index + 1}`} aria-pressed={url === image} onClick={() => setPhoto(url)}><Photo url={url} /></Button>)}</div>}
        </div>
        <div className="detail-info">
          <p className="eyebrow">{categoryName(product)}</p>
          <h1>{product.name}</h1>
          <Purchase product={product} clock={clock} variant={variant} onVariant={(id) => { setVariant(id); setPhoto(undefined); }} />
          <WishlistButton product={product} label />
          <div className="description"><h2>Бүтээгдэхүүний мэдээлэл</h2>
            {product.description ? <p>{product.description}</p> : <p>Эх каталогт дэлгэрэнгүй тайлбар нийтлээгүй байна.</p>}
            {(product.size || product.sku || product.specs.length > 0) && <dl className="specs">
              {product.size && <div><dt>Хэмжээ</dt><dd>{product.size}</dd></div>}
              {product.sku && <div><dt>Код</dt><dd>{product.sku}</dd></div>}
              {product.specs.map(({ label, value }, i) => <div key={`${label}-${i}`}><dt>{label}</dt><dd>{value}</dd></div>)}
            </dl>}
            {product.video && <TextLink href={product.video}>Бүтээгдэхүүний видео</TextLink>}
            <TextLink href="/info#delivery">Хүргэлт, үйлчилгээ</TextLink><TextLink href={origin + productPath(product)}>Эх каталог</TextLink>
          </div>
        </div>
      </div>
    </div>
    {zoom && <Modal title={product.name} close={() => setZoom(false)}><div className="zoom-image"><Photo url={image} alt={product.name} large eager /></div></Modal>}
    {related.length > 0 && <section className="wrap section"><Heading title="Холбоотой бүтээгдэхүүн" /><ProductGrid items={related} clock={clock} /></section>}
    <RecentProducts clock={clock} exclude={product.id} />
  </>;
}

export function WishlistPage({ clock }: { clock: number }): ReactElement {
  const { saved } = useStore();
  const items = saved.flatMap((id) => {
    const product = getProduct(id);
    return product ? [product] : [];
  });
  return <><PageIntro label="YOUR EDIT" title="Хадгалсан бүтээгдэхүүн" /><section className="wrap section">
    {items.length > 0 ? <ProductGrid items={items} clock={clock} /> : <div className="empty"><IconHeart size={34} stroke={1.4} /><h2>Хадгалсан бүтээгдэхүүн алга</h2><p>Барааны зүрхэн тэмдгийг дарж дараа үзэхээр хадгалаарай.</p><ActionLink href="/products">Бүтээгдэхүүн үзэх</ActionLink></div>}
  </section><RecentProducts clock={clock} /></>;
}