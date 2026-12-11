import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { IconArrowLeft, IconArrowRight, IconHeart, IconSearch, IconShoppingBag, IconZoomIn } from '@tabler/icons-react';
import { Button } from 'erxes-ui/components/button';
import { Input } from 'erxes-ui/components/input';
import { available, bestsellerIds, categories, collectionPath, collections, getProduct, inCategory, inCollection, isNew, listingPrice, matchesType, money, origin, phone, phoneHref, productCollection, productPath, products, productTypes, publicPrice, relatedProducts, stockLabel, stockState, type Lifestyle, type Product } from './catalog';
import { Quantity, useStore } from './store';
import { ActionLink, Heading, Modal, PageIntro, Photo, TextLink } from './ui';

type Collection = (typeof collections)[number];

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
  const collection = productCollection(product);
  const status = stockState(product);
  const badge = price.original !== null ? 'SALE' : isNew(product, clock) ? 'NEW ARRIVAL' :
    bestsellerIds.includes(product.id) ? 'BESTSELLER' : null;
  const direct = status !== 'out' && !product.variants.length && price.current !== null;
  return <article className="product-card">
    <div className="product-media">
      <a href={productPath(product)} tabIndex={-1} aria-hidden="true"><Photo url={product.images[0]} /></a>
      {badge && <span className="badge">{badge}</span>}
      <WishlistButton product={product} />
      <Button variant="ghost" className="quick-btn" onClick={() => setQuick(true)}>Товч үзэх</Button>
    </div>
    <div className="product-body">
      <p className="product-collection">{collection?.title ?? 'Portmeirion'}</p>
      <a className="product-name" href={productPath(product)}>{product.name}</a>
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
const recipients = [
  ['host', 'Зочломтгой хүнд', ['serve', 'glass', 'mats']],
  ['tea', 'Цайнд дуртай хүнд', ['tea', 'mugs']],
  ['home', 'Гэрээ тохижуулж буй хүнд', ['decor', 'fragrance']],
] as const;
const occasions = [
  ['housewarming', 'Шинэ гэр', ['dinnerware', 'serve', 'fragrance', 'decor']],
  ['birthday', 'Төрсөн өдөр', ['gifts', 'mugs', 'tea']],
  ['celebration', 'Тэмдэглэлт өдөр', ['gifts', 'glass', 'serve']],
] as const;

interface Filters {
  q: string;
  type: string;
  category: string;
  collection: string;
  min: string;
  max: string;
  stock: boolean;
  sort: string;
  occasion: string;
  recipient: string;
}

const blank: Filters = { q: '', type: '', category: '', collection: '', min: '', max: '', stock: false, sort: 'new', occasion: '', recipient: '' };
const batchSize = 24;
const categoryIds = new Set(categories.map(({ id }) => String(id)));

function readFilters(params: URLSearchParams, gift: boolean): Filters {
  const type = params.get('type') ?? '';
  const category = params.get('category') ?? '';
  const collection = params.get('collection') ?? '';
  const sort = params.get('sort') ?? 'new';
  const occasion = params.get('occasion') ?? '';
  const recipient = params.get('recipient') ?? '';
  const range = (key: string): string => {
    const value = params.get(key) ?? '';
    return /^\d{1,9}$/.test(value) ? value : '';
  };
  return {
    q: (params.get('q') ?? '').slice(0, 100),
    type: productTypes.some(({ id }) => id === type) ? type : '',
    category: categoryIds.has(category) ? category : '',
    collection: collections.some(({ slug }) => slug === collection) ? collection : '',
    min: range('min'), max: range('max'), stock: params.get('stock') === '1',
    sort: sortOptions.some(([id]) => id === sort) ? sort : 'new',
    occasion: gift && occasions.some(([id]) => id === occasion) ? occasion : '',
    recipient: gift && recipients.some(([id]) => id === recipient) ? recipient : '',
  };
}

function updateQuery(filters: Filters): void {
  const query = new URLSearchParams();
  if (filters.stock) query.set('stock', '1');
  for (const [key, value] of Object.entries(filters)) {
    if (typeof value !== 'string' || !value.trim() || (key === 'sort' && value === 'new')) continue;
    query.set(key, value.trim());
  }
  window.history.replaceState(null, '', location.pathname + (query.size ? `?${query}` : ''));
}

function CatalogFilters({ filters, change, fixed, availableCategories, gift }: {
  filters: Filters; change: (update: Partial<Filters>) => void; fixed?: Collection;
  availableCategories: typeof categories; gift: boolean;
}): ReactElement {
  return <div className="filters">
    <div className="filter-fields">
      <label className="search-field">Бараа хайх<span><IconSearch size={18} /><Input className="store-input" aria-label="Бараа хайх" type="search" placeholder="Нэр, цуглуулгаар…" value={filters.q} maxLength={100} onChange={(event) => change({ q: event.target.value })} /></span></label>
      <label>Төрөл<select value={filters.type} onChange={(event) => change({ type: event.target.value })}>
        <option value="">Бүгд</option>{productTypes.map(({ id, name }) => <option value={id} key={id}>{name}</option>)}
      </select></label>
      {!fixed && <label>Цуглуулга<select value={filters.collection} onChange={(event) => change({ collection: event.target.value, category: '' })}>
        <option value="">Бүгд</option>{collections.map(({ slug, title }) => <option value={slug} key={slug}>{title}</option>)}
      </select></label>}
      <label>Эрэмбэ<select value={filters.sort} onChange={(event) => change({ sort: event.target.value })}>
        {sortOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select></label>
    </div>
    <div className="filter-more">
      {(fixed || filters.collection) && availableCategories.length > 0 && <label>Дэд ангилал<select value={filters.category} onChange={(event) => change({ category: event.target.value })}>
        <option value="">Бүгд</option>{availableCategories.map(({ id, name }) => <option value={id} key={id}>{name}</option>)}
      </select></label>}
      <label>Доод үнэ (₮)<Input className="store-input" type="number" min={0} step={1} placeholder="0" value={filters.min} onChange={(event) => change({ min: event.target.value })} /></label>
      <label>Дээд үнэ (₮)<Input className="store-input" type="number" min={0} step={1} placeholder="₮" value={filters.max} onChange={(event) => change({ max: event.target.value })} /></label>
      {gift && <>
        <label>Баяр, үйл явдал<select value={filters.occasion} onChange={(event) => change({ occasion: event.target.value })}><option value="">Бүгд</option>{occasions.map(([id, name]) => <option value={id} key={id}>{name}</option>)}</select></label>
        <label>Хэнд өгөх вэ?<select value={filters.recipient} onChange={(event) => change({ recipient: event.target.value })}><option value="">Бүгд</option>{recipients.map(([id, name]) => <option value={id} key={id}>{name}</option>)}</select></label>
      </>}
      <label className="stock-filter"><input type="checkbox" checked={filters.stock} onChange={(event) => change({ stock: event.target.checked })} /> Зөвхөн бэлэн</label>
    </div>
  </div>;
}

export function CatalogPage({ clock, collection, lifestyle, gift = false, sale = false }: {
  clock: number; collection?: Collection; lifestyle?: Lifestyle; gift?: boolean; sale?: boolean;
}): ReactElement {
  const [filters, setFilters] = useState<Filters>(blank);
  const [limit, setLimit] = useState(batchSize);
  useEffect((): (() => void) => {
    const sync = (): void => {
      setFilters(readFilters(new URLSearchParams(location.search), gift));
      setLimit(batchSize);
    };
    sync();
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, [gift]);

  const selected = collection ?? collections.find(({ slug }) => slug === filters.collection);
  const source = useMemo(() => products.filter((p) => {
    if (selected && !inCollection(p, selected)) return false;
    if (lifestyle && !lifestyle.types.some((type) => matchesType(p, type))) return false;
    if (gift && stockState(p) === 'out') return false;
    return !sale || listingPrice(p, clock).original !== null;
  }), [selected, lifestyle, gift, sale, clock]);
  const availableCategories = selected ? categories.filter((cat) => cat.parent !== null && source.some((p) => inCategory(p, cat.id))) : [];
  const invalidRange = filters.min !== '' && filters.max !== '' && Number(filters.min) > Number(filters.max);
  const matches = useMemo(() => {
    if (invalidRange) return [];
    const words = filters.q.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const occasion = occasions.find(([id]) => id === filters.occasion);
    const recipient = recipients.find(([id]) => id === filters.recipient);
    const found = source.filter((p) => {
      const current = listingPrice(p, clock).current;
      const searchable = `${p.name} ${productCollection(p)?.title ?? ''} ${p.sku ?? ''}`.toLocaleLowerCase();
      return words.every((word) => searchable.includes(word)) &&
        (!filters.category || inCategory(p, Number(filters.category))) &&
        (!filters.type || matchesType(p, filters.type)) &&
        (!filters.stock || stockState(p) === 'in') &&
        (!filters.min || (current !== null && current >= Number(filters.min))) &&
        (!filters.max || (current !== null && current <= Number(filters.max))) &&
        (!occasion || occasion[2].some((type) => matchesType(p, type))) &&
        (!recipient || recipient[2].some((type) => matchesType(p, type)));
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
  }, [filters, source, invalidRange, clock]);

  function change(update: Partial<Filters>): void {
    const next = { ...filters, ...update };
    setFilters(next);
    setLimit(batchSize);
    updateQuery(next);
  }
  const title = collection?.title ?? lifestyle?.title ?? (gift ? 'Thoughtful Gifting' : sale ? 'Sale' : 'Бүх бүтээгдэхүүн');
  return <>
    <PageIntro label={collection ? 'THE COLLECTIONS' : gift ? 'THE GIFT EDIT' : lifestyle ? 'SET THE SCENE' : 'PORTMEIRION MONGOLIA'} title={title}>
      {collection?.description && <p>{collection.description}</p>}{lifestyle && <p>{lifestyle.copy}</p>}
      {gift && <p>Хэнд, ямар баяраар бэлэглэхээ сонгоод төсөвтөө тохируулан шүүгээрэй.</p>}
    </PageIntro>
    <section className="wrap section catalog">
      <CatalogFilters filters={filters} change={change} fixed={collection} availableCategories={availableCategories} gift={gift} />
      <div className="filter-meta"><p aria-live="polite">{matches.length} бүтээгдэхүүн</p>
        <Button variant="ghost" className="plain-btn" onClick={() => change(blank)}>Шүүлт арилгах</Button></div>
      {invalidRange && <p role="alert" className="out">Дээд үнэ нь доод үнээс бага байж болохгүй.</p>}
      {matches.length ? <ProductGrid items={matches.slice(0, limit)} clock={clock} /> :
        <div className="empty"><IconSearch size={34} /><h2>{sale ? 'Одоогоор идэвхтэй хямдрал байхгүй байна' : 'Бүтээгдэхүүн олдсонгүй'}</h2><ActionLink href="/products">Бүх бүтээгдэхүүн</ActionLink></div>}
      {matches.length > limit && <div className="load-more"><Button variant="ghost" className="action line" onClick={() => setLimit((value) => value + batchSize)}>Дахин {Math.min(batchSize, matches.length - limit)} бүтээгдэхүүн үзэх <IconArrowRight size={16} /></Button></div>}
    </section>
  </>;
}

function Purchase({ product, clock, variant, onVariant }: {
  product: Product; clock: number; variant?: number; onVariant?: (id: number) => void;
}): ReactElement {
  const { add } = useStore();
  const [selected, setSelected] = useState(-1);
  const [quantity, setQuantity] = useState(product.minimum);
  const option = product.variants.find(({ id }) => id === (variant ?? selected));
  const price = option ? publicPrice(option, clock) : listingPrice(product, clock);
  const state = option ? available(product, option) ? option.stock === null ? 'unknown' : 'in' : 'out' : stockState(product);
  const ready = !product.variants.length || option !== undefined;
  const maximum = ready && state !== 'out' ? (option ?? product).stock ?? 999 : product.minimum;
  return <>
    <PriceDisplay price={price} from={!option && product.variants.length > 1} />
    <p className={`stock ${state}`}>{stockLabel[state]}</p>
    {product.variants.length > 0 && <label className="variant-field">Хувилбар<select value={variant ?? selected} onChange={(event) => {
      const id = Number(event.target.value);
      setSelected(id); setQuantity(product.minimum); onVariant?.(id);
    }}><option value={-1}>Хувилбараа сонгох</option>{product.variants.map((item) => {
      const current = publicPrice(item, clock).current;
      return <option value={item.id} key={item.id}>{item.name}{current === null ? '' : ` · ${money(current)}`}{available(product, item) ? '' : ' · Түр дууссан'}</option>;
    })}</select></label>}
    <div className="purchase-row">
      {price.current === null ? <ActionLink href={phoneHref(phone)}>Үнэ лавлах</ActionLink> : <>
        <Quantity value={quantity} minimum={product.minimum} maximum={maximum} change={setQuantity} />
        <Button variant="ghost" className="action solid" disabled={!ready || state === 'out'} onClick={() => add(product.id, option?.id ?? null, quantity)}><IconShoppingBag size={18} /> Сагсанд нэмэх</Button>
      </>}
    </div>
  </>;
}

export function RecentProducts({ clock, exclude }: { clock: number; exclude?: number }): ReactElement | null {
  const { recent } = useStore();
  const items = recent.flatMap((id) => {
    const product = getProduct(id);
    return product && id !== exclude ? [product] : [];
  }).slice(0, 4);
  return items.length > 0 ? <section className="wrap section"><Heading label="YOUR EDIT" title="Сүүлд үзсэн" /><ProductGrid items={items} clock={clock} /></section> : null;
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
  const collection = productCollection(product);
  const related = relatedProducts(product);
  return <>
    <div className="wrap section detail">
      <nav className="crumbs" aria-label="Одоогийн зам"><a href="/products"><IconArrowLeft size={17} /> Бүтээгдэхүүн</a>{collection && <a href={collectionPath(collection.slug)}>{collection.title}</a>}</nav>
      <div className="detail-grid">
        <div className="gallery">
          <div className="detail-image">
            <Photo url={image} alt={product.name} large eager />
            {image && <Button variant="ghost" className="icon-btn zoom-btn" onClick={() => setZoom(true)} aria-label="Зураг томруулах"><IconZoomIn size={23} stroke={1.5} /></Button>}
          </div>
          {images.length > 1 && <div className="thumbnails">{images.map((url, index) => <Button variant="ghost" key={url} className="thumb" aria-label={`Зураг ${index + 1}`} aria-pressed={url === image} onClick={() => setPhoto(url)}><Photo url={url} /></Button>)}</div>}
        </div>
        <div className="detail-info">
          {collection && <a className="eyebrow" href={collectionPath(collection.slug)}>{collection.title}</a>}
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
    {related.length > 0 && <section className="wrap section"><Heading label="COMPLETE THE TABLE" title="Холбоотой бүтээгдэхүүн" /><ProductGrid items={related} clock={clock} /></section>}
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