import { useRef, useState, type ReactElement } from 'react';
import { IconArrowLeft, IconArrowRight, IconArrowUpRight } from '@tabler/icons-react';
import { Button } from 'erxes-ui/components/button';
import art from '../data/art.json';
import { brandById, brands, displayPrice, inCategory, money, newest, popular, productById, productPath, products, type Product } from './catalog';
import { ProductCard, ProductGrid } from './shop';
import { ActionLink, Heading, PageIntro, Photo, TextLink } from './ui';

const skincare = 265906;
const makeup = 265902;
const tools = 265914;
const hair = 105403;

const homeBrands = [...art.brands.map(({ brand }) => brand),
  ...brands.filter(({ id }) => !art.brands.some(({ brand }) => brand === id)).map(({ id }) => id)]
  .flatMap((id) => {
    const brand = brandById(id);
    return brand ? [brand] : [];
  });

function Hero({ clock }: { clock: number }): ReactElement {
  const serum = art.brands.find(({ brand }) => brand === 9211) ?? art.hero;
  const product = productById(serum.id);
  const blush = productById(art.makeup.id);
  const price = product ? displayPrice(product, clock).current : null;

  return <section className="hero">
    <div className="wrap hero-grid">
      <div className="hero-copy">
        <h1>Таны гоо сайхны <em>шинэ ертөнц.</em></h1>
        <p className="hero-subtitle">Дэлхийн гоо сайхны брэндүүдийг нэг дороос.</p>
        <div className="hero-actions">
          <ActionLink href="/products">Бүтээгдэхүүн үзэх <IconArrowRight size={18} stroke={1.6} /></ActionLink>
          <TextLink href="#brands">Брэндүүдтэй танилцах</TextLink>
        </div>
      </div>
      <div className="hero-art">
        <figure className="hero-image">
          <Photo url={serum.url} alt={product?.name.trim() ?? 'S cosmetics'} large eager prioritySizes="(max-width: 700px) 82vw, 46vw" />
          {product && <figcaption>
            <a href={productPath(product)}>
              <span><strong>Rose Collagen Serum</strong>{price !== null && <small>{money(price)}</small>}</span>
              <IconArrowUpRight size={19} stroke={1.4} />
            </a>
          </figcaption>}
        </figure>
        {blush && <a className="hero-inset" href={productPath(blush)} aria-label={blush.name.trim()}>
          <Photo url={blush.image} alt="" prioritySizes="(max-width: 700px) 25vw, 15vw" />
          <span>MOIRA blush <IconArrowUpRight size={14} stroke={1.4} /></span>
        </a>}
      </div>
    </div>
  </section>;
}

function BrandPicker({ clock }: { clock: number }): ReactElement {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const selected = homeBrands.find(({ id }) => id === selectedId);
  const items = selected ? newest.filter(({ brand }) => brand === selected.id).slice(0, 4) : [];

  return <section className="brand-picker" id="brands" aria-labelledby="brand-picker-heading">
    <div className="wrap">
      <div className="brand-picker-heading">
        <h2 id="brand-picker-heading">Дуртай брэндээ сонго</h2>
        <TextLink href="/brands">Бүх брэнд</TextLink>
      </div>
      <div className="brand-shortcuts" role="group" aria-labelledby="brand-picker-heading">
        {homeBrands.map(({ id, name, image }) => {
          const active = selectedId === id;
          return <Button key={id} type="button" className="brand-shortcut" variant="ghost"
            aria-expanded={active} aria-controls="home-brand-products"
            onClick={() => setSelectedId(active ? null : id)}>
            <span className="brand-shortcut-icon"><Photo url={image} alt="" prioritySizes="64px" /></span>
            <span className="brand-shortcut-name">{name}</span>
          </Button>;
        })}
      </div>
      <p className="sr-only" aria-live="polite">{selected && selected.name + ' · ' + items.length + ' бүтээгдэхүүн'}</p>
      <div className="brand-preview" id="home-brand-products" hidden={!selected}>
        {selected && <>
          <div className="brand-preview-heading">
            <h3>{selected.name}</h3>
            <TextLink href={'/products?brand=' + selected.id}>Бүх бүтээгдэхүүн үзэх</TextLink>
          </div>
          {items.length > 0
            ? <ProductGrid key={selected.id} className="brand-preview-grid" items={items} clock={clock} />
            : <p>Одоогоор бүтээгдэхүүн байхгүй.</p>}
        </>}
      </div>
    </div>
  </section>;
}

export function BrandGallery(): ReactElement {
  const featuredIds = new Set(art.brands.map(({ brand }) => brand));
  return <>
    <PageIntro label="S cosmetics" title="Брэндүүд" />
    <section className="wrap section brand-section" id="brands">
      <div className="brand-editorial">{art.brands.map(({ brand, id, url, tone, intro }, index) => {
        const record = brandById(brand);
        const product = productById(id);
        if (!record) return null;
        return <article className={`brand-panel ${tone} brand-panel-${index + 1}`} key={brand}>
          <div className="brand-copy">
            {record.image && <Photo url={record.image} className="brand-logo" />}
            <h3>{record.name}</h3><p>{intro}</p>
            <TextLink href={`/brands/${brand}`}>Брэнд үзэх</TextLink>
          </div>
          {product && <a className="brand-art" href={productPath(product)} aria-label={product.name}><Photo url={url} large /></a>}
        </article>;
      })}</div>
      <div className="other-brands">{brands.filter(({ id }) => !featuredIds.has(id)).map(({ id, name, image }) => <a href={`/brands/${id}`} key={id}><Photo url={image} /><span>{name}</span><IconArrowUpRight size={18} stroke={1.5} /></a>)}</div>
    </section>
  </>;
}

export function BrandPage({ id, clock }: { id: number; clock: number }): ReactElement | null {
  const record = brandById(id);
  if (!record) return null;
  const campaign = art.brands.find(({ brand }) => brand === id);
  const items = newest.filter(({ brand }) => brand === id);
  const highlight = campaign ? productById(campaign.id) : undefined;
  const edit = highlight ? [highlight, ...items.filter((item) => item.id !== highlight.id)].slice(0, 12) : items.slice(0, 12);
  return <>
    <PageIntro label="S cosmetics · Брэндүүд" title={record.name} />
    {campaign && <section className={`wrap section brand-intro ${campaign.tone}`}>
      <div>{record.image && <Photo url={record.image} className="brand-logo" />}
        <h2>{record.name}</h2><p>{campaign.intro}</p>
        <ActionLink href={`/products?brand=${id}`}>Бүх бүтээгдэхүүн үзэх <IconArrowRight size={17} /></ActionLink>
      </div><Photo url={campaign.url} alt={record.name} large />
    </section>}
    <section className="wrap section brand-list">
      <Heading title="Бүтээгдэхүүн" action={<TextLink href={`/products?brand=${id}`}>Бүх {items.length} бүтээгдэхүүн</TextLink>} />
      <ProductGrid items={edit} clock={clock} />
    </section>
  </>;
}

function Bestsellers({ clock }: { clock: number }): ReactElement {
  const rail = useRef<HTMLDivElement>(null);
  function scroll(direction: number): void {
    const element = rail.current;
    if (!element) return;
    element.scrollBy({ left: Math.round(element.clientWidth * .85) * direction, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }
  return <section className="best-section section"><div className="wrap">
    <Heading label="Их борлуулалттай" title="Эрэлттэй бүтээгдэхүүн." action={<TextLink href="/products?sort=popular">Бүгдийг үзэх</TextLink>} />
    <div className="rail-controls"><Button variant="ghost" className="icon-btn" onClick={() => scroll(-1)} aria-label="Өмнөх бүтээгдэхүүн"><IconArrowLeft size={22} stroke={1.5} /></Button>
      <Button variant="ghost" className="icon-btn" onClick={() => scroll(1)} aria-label="Дараагийн бүтээгдэхүүн"><IconArrowRight size={22} stroke={1.5} /></Button></div>
    <div className="product-rail" ref={rail} tabIndex={0} aria-label="Эрэлттэй бүтээгдэхүүн">{popular.slice(0, 12).map((item) => <ProductCard key={item.id} product={item} clock={clock} />)}</div>
  </div></section>;
}

const skinLinks = [
  ['Cleanser', 'Цэвэрлэгч'], ['Toner', 'Тонер'], ['Serum', 'Серум'], ['Cream', 'Чийгшүүлэгч'],
  ['Sun', 'Нарны тос'], ['Mask', 'Маск'], ['Set', 'Багц'],
] as const;
const makeupLinks = [
  ['Foundation', 'Суурь энгэсэг'], ['Cushion', 'Күшон'], ['Lip', 'Уруул'], ['Palette', 'Палет'],
  ['Blush', 'Хацар өнгөлөгч'], ['Highlighter', 'Гэрэлтүүлэгч'], ['Concealer', 'Өө дарагч'],
] as const;

function DiscoveryLinks({ category, items }: { category: number; items: readonly (readonly [string, string])[] }): ReactElement {
  return <div className="discovery-links">
    {items.filter(([query]) => products.some((item) => inCategory(item, category) && item.name.toLowerCase().includes(query.toLowerCase())))
      .map(([query, name]) => <a href={`/products?category=${category}&q=${encodeURIComponent(query)}`} key={query}>{name}<IconArrowUpRight size={14} stroke={1.5} /></a>)}
  </div>;
}

function Campaigns(): ReactElement {
  return <>
    <section className="skincare campaign"><div className="wrap skin-layout">
      <figure><Photo url={art.skincare.url} alt="DERMANIQUE брэндийн арьс арчилгаа" large /></figure>
      <div className="campaign-copy"><p className="eyebrow">Арьс арчилгаа</p><h2>Арьс арчилгаа бол өөртөө өгөх хамгийн гоё бэлэг.</h2>
        <p>DERMANIQUE, NEURADERM, Lon.G болон бусад брэнд.</p>
        <DiscoveryLinks category={skincare} items={skinLinks} />
        <ActionLink href={`/products?category=${skincare}`}>Арьс арчилгаа үзэх <IconArrowRight size={17} /></ActionLink>
      </div>
    </div></section>
    <section className="section wrap makeup campaign">
      <div className="makeup-copy campaign-copy"><p className="eyebrow">Нүүр будалт</p><h2>Өөрийн өнгийг ол.</h2>
        <p>MOIRA, INTO YOU, BEAUTY CREATIONS, M COVER-ийн будалтын цуглуулга.</p>
        <DiscoveryLinks category={makeup} items={makeupLinks} />
        <ActionLink href={`/products?category=${makeup}`} tone="line">Будалтын цуглуулга <IconArrowRight size={17} /></ActionLink>
      </div><figure><Photo url={art.makeup.url} alt="MOIRA хацар өнгөлөгчийн будалтын зураг" large /></figure>
    </section>
  </>;
}

function Recent({ clock }: { clock: number }): ReactElement {
  const starters = [makeup, skincare, hair, tools].flatMap((category) => {
    const item = newest.find((product) => inCategory(product, category));
    return item ? [item] : [];
  });
  const items: Product[] = [...new Map([...starters, ...newest.slice(0, 5)].map((item) => [item.id, item])).values()].slice(0, 5);
  return <section className="wrap section arrivals">
    <Heading label="Шинээр нэмэгдсэн" title="Шинэ бүтээгдэхүүн." action={<TextLink href="/products?sort=new">Бүгдийг үзэх</TextLink>} />
    <ProductGrid className="arrival-grid" items={items} clock={clock} />
  </section>;
}

function Extras(): ReactElement {
  return <section className="extras section"><div className="wrap extras-grid">
    <a className="extra-tile" href={`/products?category=${tools}`}><Photo url={art.tools.url} alt="" large /><span><strong>Будалтын хэрэгсэл</strong><IconArrowUpRight size={20} stroke={1.5} /></span></a>
    <a className="extra-tile" href={`/products?category=${hair}`}><Photo url={art.hair.url} alt="" large /><span><strong>Үс арчилгаа</strong><IconArrowUpRight size={20} stroke={1.5} /></span></a>
  </div></section>;
}

export function Home({ clock }: { clock: number }): ReactElement {
  const offers = newest.filter((item) => displayPrice(item, clock).original !== null).slice(0, 4);
  return <><Hero clock={clock} /><BrandPicker clock={clock} /><Bestsellers clock={clock} /><Campaigns /><Recent clock={clock} /><Extras />
    {offers.length > 0 && <section className="wrap section"><Heading title="Тусгай санал" action={<TextLink href="/saled-products">Бүх хямдрал</TextLink>} /><ProductGrid items={offers} clock={clock} /></section>}</>;
}
