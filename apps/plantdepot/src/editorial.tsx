import { useEffect, useRef, type ReactElement, type ReactNode } from 'react';
import { IconArrowDown, IconArrowRight, IconArrowUpRight, IconDroplet, IconLeaf } from '@tabler/icons-react';
import { about, brandName, brands, getProduct, populatedCategories, productPath, shop } from './catalog';
import { ProductGrid } from './shop';
import { ActionLink, Heading, PageIntro, Photo, TextLink } from './ui';

const getPhoto = (id: number, index = 0): string | undefined => getProduct(id)?.images[index];
const featured = [922023, 431367, 100182, 922061, 922039, 285461, 929809]
  .flatMap((id) => {
    const product = getProduct(id);
    return product ? [product] : [];
  });

const categoryArt: Record<number, { item: number; image: number; intro: string }> = {
  29917: { item: 328843, image: 3, intro: 'Хэлбэр, өнгө, материалын сонголт' },
  29916: { item: 606679, image: 1, intro: 'Орон зайд ногоон өнгө нэмэх' },
  29918: { item: 578314, image: 3, intro: 'Ургамлын үндэс, ургалтад зориулсан хөрс' },
  29914: { item: 922039, image: 2, intro: 'Усалгаа, арчилгааны хэрэгсэл' },
  339992: { item: 929807, image: 0, intro: 'ARTGLASS-ийн болор гэрэлтүүлэг' },
};

const brandArt = [
  { id: 452, item: 328809, image: 4, title: 'LECHUZA', intro: 'Дотор болон гадна орчинд зориулсан загварлаг сав, өөрөө услах шийдлүүд.' },
  { id: 464, item: 93005, image: 1, title: 'PÖPPELMANN', intro: 'Ургамал тарих, шилжүүлэн суулгах сав ба дагалдах хэрэгсэл.' },
  { id: 6621, item: 606543, image: 1, title: 'Fleur Ami', intro: 'Материал, гадаргуу, хэлбэрийг онцолсон интерьерийн гоёлын сав.' },
  { id: 10742, item: 929807, image: 0, title: 'ARTGLASS', intro: 'Интерьерт зориулсан Чех болор гэрэлтүүлэг.' },
];

const inspirations = [
  { item: 922023, image: 2, title: 'Зочны өрөө', text: 'Намхан сав, өргөн навчаар суудлын буланд зөөлөн ногоон өнгө оруулаарай.' },
  { item: 103647, image: 1, title: 'Ажлын орчин', text: 'Өндөр нарийхан савыг цонхны дэргэд байрлуулж, чөлөөтэй зай үлдээгээрэй.' },
  { item: 100258, image: 3, title: 'Тагт ба террас', text: 'Урт саванд цэцэгсээ эгнүүлж, тагтны харагдацыг улирлаар өөрчлөөрэй.' },
];

function MotionSection({ children, className }: { children: ReactNode; className: string }): ReactElement {
  const section = useRef<HTMLElement>(null);

  useEffect((): (() => void) | undefined => {
    const element = section.current;
    if (!element || matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        element.classList.add('in-view');
        observer.disconnect();
      }
    }, { threshold: 0.08 });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return <section ref={section} className={className}>{children}</section>;
}

export function Categories({ standalone = false }: { standalone?: boolean }): ReactElement {
  const cards = populatedCategories.filter(({ id }) => categoryArt[id]);
  return <>
    {standalone && <PageIntro label="Mandala Plant Depot" title="Бүтээгдэхүүний ангилал" />}
    <MotionSection className="wrap section category-edit">
      {!standalone && <Heading label="Explore the collections" title="Ургамалтай орон зай" action={<TextLink href="/products">Бүх бүтээгдэхүүн</TextLink>} />}
      <div className="category-editorial">
        {cards.map(({ id, name }) => {
          const art = categoryArt[id];
          return <a className="category-tile" key={id} href={`/products?category=${id}`}>
            <div className="category-image"><Photo url={getPhoto(art.item, art.image)} /></div>
            <div className="category-copy"><div><h3>{name}</h3><p>{art.intro}</p></div><IconArrowUpRight size={22} stroke={1.4} /></div>
          </a>;
        })}
      </div>
    </MotionSection>
  </>;
}

export function BrandGallery({ standalone = false }: { standalone?: boolean }): ReactElement {
  const selection = standalone ? brandArt : brandArt.slice(0, 3);
  return <>
    {standalone && <PageIntro label="Mandala Plant Depot" title="Манай брэндүүд" />}
    <MotionSection className={`brand-section section${standalone ? ' brand-directory' : ''}`}>
      <div className="wrap">
        {!standalone && <Heading label="Our brands" title="Загвар бүрийн онцлог" action={<TextLink href="/brands">Бүх брэнд</TextLink>} />}
        <div className="brand-editorial">
          {selection.map(({ id, item, image, title, intro }) => {
            const brand = brands.find((entry) => entry.id === id);
            if (!brand) return null;
            return <article className={`brand-tile brand-${id}`} key={id}>
              <a className="brand-image" href={`/products?brand=${id}`} aria-label={title}><Photo url={getPhoto(item, image)} /></a>
              <div className="brand-copy"><Photo url={brand.image} className="brand-logo" /><h3>{title}</h3><p>{intro}</p>
                <TextLink href={`/products?brand=${id}`}>Бүтээгдэхүүн үзэх</TextLink>
              </div>
            </article>;
          })}
        </div>
      </div>
    </MotionSection>
  </>;
}

export function Inspiration({ standalone = false }: { standalone?: boolean }): ReactElement {
  return <MotionSection className={`wrap section living-section${standalone ? ' living-page' : ''}`}>
    <Heading label="Mandala journal" title="Living With Nature" />
    <div className="living-grid">
      {inspirations.map(({ item, image, title, text }) => {
        const product = getProduct(item);
        if (!product) return null;
        return <article key={item} className="living-card">
          <a className="living-image" href={productPath(product)} tabIndex={-1} aria-hidden="true"><Photo url={getPhoto(item, image)} large /></a>
          <div className="living-copy"><h3>{title}</h3><p>{text}</p><TextLink href={productPath(product)}>{product.name}</TextLink></div>
        </article>;
      })}
    </div>
  </MotionSection>;
}

const heroItem = getProduct(922023);
export const heroImage = heroItem?.images[5];

export function Home({ clock }: { clock: number }): ReactElement {
  return <>
    <section className="botanical-hero">
      <div className="hero-copy">
        <p className="eyebrow"><span /> Botanical Living</p>
        <h1 lang="en">Bring Nature<br />Into Your <em>Space.</em></h1>
        <p className="hero-subtitle">Ургамал, орон зай, дизайны төгс зохицол.</p>
        <div className="hero-actions"><ActionLink href="/products">Дэлгүүр үзэх <IconArrowRight size={18} stroke={1.6} /></ActionLink>
          <TextLink href="/brands">Брэндүүдтэй танилцах</TextLink></div>
        <span className="leaf-decor one" aria-hidden="true" /><span className="leaf-decor two" aria-hidden="true" />
      </div>
      {heroItem && <figure className="hero-figure">
        <Photo url={heroImage} alt="Нарны гэрэлтэй өрөөнд байрлуулсан LECHUZA NAVIO Color савнууд" large eager prioritySizes="(max-width: 700px) 100vw, 55vw" />
        <figcaption><a href={productPath(heroItem)}><span><small>{brandName(heroItem.brand)}</small>{heroItem.name}</span><IconArrowUpRight size={19} stroke={1.4} /></a></figcaption>
      </figure>}
    </section>
    <div className="benefit-strip"><div className="wrap"><a href="/category"><IconLeaf size={18} stroke={1.5} /> Цэцгийн сав, ваар</a>
      <a href="/products?brand=452"><IconDroplet size={18} stroke={1.5} /> Өөрөө услах шийдэл</a>
      <a href="#collection"><IconArrowDown size={18} stroke={1.5} /> Онцлох бүтээгдэхүүн</a></div></div>
    <Categories />
    <MotionSection className="section featured-edit">
      <div className="wrap" id="collection"><Heading label="The Mandala edit" title="Онцлох бүтээгдэхүүн" action={<TextLink href="/products">Дэлгүүр үзэх</TextLink>} />
        <ProductGrid items={featured} clock={clock} /></div>
    </MotionSection>
    <BrandGallery />
    <Inspiration />
    <StoryBand />
  </>;
}

function StoryBand(): ReactElement {
  return <MotionSection className="story-section section">
    <div className="wrap story-band"><div className="story-photo"><Photo url={getPhoto(329967, 3)} large /></div>
      <div className="story-copy"><p className="eyebrow"><span /> Mandala Plant Depot</p>
        <h2>Өдөр тутмын амьдралд ногоон өнгө</h2><p>{shop.description}</p>
        <ActionLink href="/about" tone="ivory">Бидний тухай <IconArrowRight size={18} /></ActionLink>
      </div>
    </div>
  </MotionSection>;
}

export function AboutPage(): ReactElement {
  return <><PageIntro label="Mandala Plant Depot" title="Бидний тухай" /><StoryBand />
    <div className="wrap section about-links"><TextLink href="/brands">Брэндүүдтэй танилцах</TextLink>
      {about.video && <TextLink href={about.video}>Mandala-ийн танилцуулга видео</TextLink>}
      <TextLink href="/contact">Дэлгүүрийн хаяг</TextLink></div>
  </>;
}
