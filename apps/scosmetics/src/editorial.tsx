import { useRef, type ReactElement } from 'react';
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

function Hero({ clock }: { clock: number }): ReactElement {
  const product = productById(art.hero.id);
  const secondary = productById(art.heroInset.id);
  const price = product ? displayPrice(product, clock).current : null;
  return <section className="hero">
    <div className="wrap hero-grid">
      <div className="hero-copy">
        <p className="eyebrow"><span /> S cosmetics</p>
        <h1>Таны гоо сайхны <em>шинэ ертөнц.</em></h1>
        <p className="hero-subtitle">Дэлхийн гоо сайхны брэндүүдийг нэг дороос.</p>
        <div className="hero-actions"><ActionLink href="/products">Бүтээгдэхүүн үзэх <IconArrowRight size={18} stroke={1.6} /></ActionLink>
          <TextLink href="#brands">Брэндүүдтэй танилцах</TextLink></div>
      </div>
      <figure className="hero-image">
        <Photo url={art.hero.url} alt="DERMANIQUE-ийн арьс арчилгааны цуглуулга" large eager prioritySizes="(max-width: 700px) 96vw, 58vw" />
        {product && <figcaption><a href={productPath(product)}><span><small>{brandById(product.brand)?.name}</small>{product.name}{price !== null && <small>{money(price)}</small>}</span><IconArrowUpRight size={19} stroke={1.4} /></a></figcaption>}
      </figure>
      {secondary && <a className="hero-inset" href={productPath(secondary)}><Photo url={art.heroInset.url} alt={secondary.name} large /><span>MOIRA <IconArrowUpRight size={15} stroke={1.4} /></span></a>}
    </div>
  </section>;
}

export function BrandGallery({ standalone = false }: { standalone?: boolean }): ReactElement {
  const featuredIds = new Set(art.brands.map(({ brand }) => brand));
  return <>
    {standalone && <PageIntro label="S cosmetics" title="Брэндүүд" />}
    <section className="wrap section brand-section" id="brands">
      {!standalone && <Heading label="Брэндийн цуглуулга" title="Брэндүүдтэй танилцах." action={<TextLink href="/brands">Бүх брэнд</TextLink>} />}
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
      {standalone && <div className="other-brands">{brands.filter(({ id }) => !featuredIds.has(id)).map(({ id, name, image }) => <a href={`/brands/${id}`} key={id}><Photo url={image} /><span>{name}</span><IconArrowUpRight size={18} stroke={1.5} /></a>)}</div>}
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

function FeaturedBrand({ clock }: { clock: number }): ReactElement {
  const product = productById(art.feature.id);
  const amount = product ? displayPrice(product, clock).current : null;
  return <section className="feature-band">
    <div className="wrap feature-layout">
      <figure><Photo url={art.feature.url} alt="ARGANMIDAS Rosemary үс арчилгааны бүтээгдэхүүн" large /></figure>
      <div className="feature-copy"><p className="eyebrow">Онцлох брэнд</p><h2>ARGANMIDAS</h2><p>Үсний тос, шампунь, маск болон арчилгааны багц.</p>
        {product && <p className="feature-product"><a href={productPath(product)}>{product.name}</a>{amount !== null && <strong>{money(amount)}</strong>}</p>}
        <ActionLink href="/brands/9220" tone="ivory">Брэнд үзэх <IconArrowRight size={17} /></ActionLink>
      </div>
    </div>
  </section>;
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
  return <><Hero clock={clock} /><BrandGallery /><Bestsellers clock={clock} /><Campaigns /><FeaturedBrand clock={clock} /><Recent clock={clock} /><Extras />
    {offers.length > 0 && <section className="wrap section"><Heading title="Тусгай санал" action={<TextLink href="/saled-products">Бүх хямдрал</TextLink>} /><ProductGrid items={offers} clock={clock} /></section>}</>;
}
