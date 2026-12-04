import { useEffect, useRef, useState, type ReactElement } from 'react';
import { IconArrowLeft, IconArrowRight, IconBrandYoutube, IconPlayerPause, IconPlayerPlay } from '@tabler/icons-react';
import { Button } from 'erxes-ui/components/button';
import { getProduct, listingPrice, money, productCollection, productPath, shop } from './catalog';
import { Heading, Modal, PageIntro, Photo, TextLink } from './ui';

const cups = [
  { id: 26890, color: 'blue' }, { id: 988423, color: 'rose' }, { id: 970253, color: 'green' },
  { id: 987541, color: 'blue' }, { id: 596909, color: 'ivory' }, { id: 988426, color: 'green' },
  { id: 112925, color: 'blue' }, { id: 35324, color: 'rose' },
].flatMap(({ id, color }) => {
  const product = getProduct(id);
  return product ? [{ product, color }] : [];
});

export function CupCurrent({ clock }: { clock: number }): ReactElement | null {
  const viewport = useRef<HTMLDivElement>(null);
  const original = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [hovering, setHovering] = useState(false);
  const [focused, setFocused] = useState(false);

  useEffect((): (() => void) => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = (): void => setReduced(preference.matches);
    sync();
    preference.addEventListener('change', sync);
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.18 });
    if (viewport.current) observer.observe(viewport.current);
    return () => {
      preference.removeEventListener('change', sync);
      observer.disconnect();
    };
  }, []);

  useEffect((): (() => void) | undefined => {
    const node = viewport.current;
    const run = original.current;
    if (!node || !run || paused || reduced || !visible || hovering || focused) return;
    let position = node.scrollLeft;
    let previous = 0;
    let frame = 0;
    const animate = (time: number): void => {
      if (previous !== 0) position += Math.min(time - previous, 64) * 0.029;
      previous = time;
      const extent = run.offsetWidth;
      if (extent > 0) {
        position %= extent;
        node.scrollLeft = position;
      }
      frame = window.requestAnimationFrame(animate);
    };
    frame = window.requestAnimationFrame(animate);
    return () => window.cancelAnimationFrame(frame);
  }, [paused, reduced, visible, hovering, focused]);

  function step(direction: -1 | 1): void {
    const node = viewport.current;
    const run = original.current;
    const card = run?.firstElementChild;
    if (!node || !run || !card) return;
    setPaused(true);
    const distance = card.getBoundingClientRect().width + 12;
    const maximum = reduced ? node.scrollWidth - node.clientWidth : run.offsetWidth;
    const next = node.scrollLeft + distance * direction;
    const target = next < 0 ? maximum : next > maximum ? 0 : next;
    node.scrollTo({ left: Math.max(0, target), behavior: reduced ? 'instant' : 'smooth' });
  }

  if (!cups.length) return null;
  const moving = visible && !paused && !reduced && !hovering && !focused;
  return <section className="cup-current section" id="cups" aria-labelledby="cups-title">
    <div className="wrap">
      <div className="cup-heading">
        <div><p className="eyebrow">MUGS &amp; CUPS</p><h2 id="cups-title">The Art of the Cup</h2></div>
        <div className="cup-controls">
          <TextLink href="/products?type=mugs">Бүх аягыг үзэх</TextLink>
          <div className="cup-buttons">
            <Button type="button" className="icon-btn cup-control" variant="ghost" aria-label="Өмнөх аяга" onClick={() => step(-1)}><IconArrowLeft size={17} /></Button>
            {!reduced && <Button type="button" className="icon-btn cup-control" variant="ghost" aria-label={paused ? 'Гүйлгэж эхлэх' : 'Гүйлгэлтийг түр зогсоох'} onClick={() => setPaused((value) => !value)}>
              {paused ? <IconPlayerPlay size={16} /> : <IconPlayerPause size={16} />}
            </Button>}
            <Button type="button" className="icon-btn cup-control" variant="ghost" aria-label="Дараагийн аяга" onClick={() => step(1)}><IconArrowRight size={17} /></Button>
          </div>
        </div>
      </div>
      <div className="cup-viewport" ref={viewport} data-moving={moving} tabIndex={0} aria-label="Аяганы галерей"
        onMouseEnter={() => setHovering(true)} onMouseLeave={() => setHovering(false)}
        onFocus={() => setFocused(true)} onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
        }}
        onTouchStart={() => setPaused(true)} onWheel={(event) => {
          if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) setPaused(true);
        }}>
        <div className="cup-track">
          {[false, true].map((clone) => <div className={`cup-run${clone ? ' cup-copy' : ''}`} key={String(clone)}
            ref={clone ? undefined : original} aria-hidden={clone || undefined}>
            {cups.map(({ product, color }) => {
              const price = listingPrice(product, clock).current;
              return <a className="cup-tile" key={product.id} href={productPath(product)} tabIndex={clone ? -1 : undefined}>
                <span className={`cup-image ${color}`}><Photo url={product.images[0]} /></span>
                <span className="cup-meta">
                  <span className="cup-collection">{productCollection(product)?.title ?? 'Portmeirion'}</span>
                  <strong>{product.name}</strong>
                  {price !== null && <span className="cup-price">{money(price)}</span>}
                </span>
              </a>;
            })}
          </div>)}
        </div>
      </div>
    </div>
  </section>;
}

const films = [
  { id: '8jn8OAMKkPg', title: 'Portmeirion Botanic Garden 50th Anniversary', topic: 'Botanic Garden' },
  { id: '7cxOqbcVy0I', title: 'Introducing Portmeirion Minerals', topic: 'Minerals' },
  { id: '6JenB6z-MYY', title: 'Susan Williams-Ellis, Founder of Portmeirion Pottery', topic: 'British Heritage' },
  { id: 'NxfERGjGyjs', title: 'Introducing Sara Miller London', topic: 'Sara Miller' },
  { id: 'FQzDOHyBJnk', title: 'Wrendale Designs - Meet the Designer', topic: 'Wrendale' },
  { id: 'PNsdi8VJWgs', title: 'Sophie Conran for Portmeirion - Floret and Arbor', topic: 'Sophie Conran' },
] as const;
type Film = (typeof films)[number];

export function FilmGallery({ compact = false }: { compact?: boolean }): ReactElement {
  const [active, setActive] = useState<Film>();
  return <section className={`films section${compact ? ' films-compact' : ''}`} id="films"><div className="wrap">
    {compact && <Heading label="PORTMEIRION UK" title="Portmeirion Films" action={<TextLink href="/videos">Бүх бичлэг</TextLink>} />}
    <div className="film-grid">{(compact ? films.slice(0, 3) : films).map((film) => <article className="film-card" key={film.id}>
      <Button variant="ghost" type="button" className="film-launch" aria-label={`Бичлэг үзэх: ${film.title}`} onClick={() => setActive(film)}>
        <Photo url={`/media/film-${film.id}.webp`} />
        <span className="film-play"><IconPlayerPlay size={20} fill="currentColor" aria-hidden="true" /></span>
      </Button>
      <p className="eyebrow">{film.topic}</p>
      <h3>{film.title}</h3>
    </article>)}</div>
    {!compact && shop.youtube && <div className="film-channel"><TextLink href={shop.youtube}>Portmeirion UK · YouTube</TextLink></div>}
    {active && <Modal title={active.title} close={() => setActive(undefined)}>
      <iframe className="film-player" title={active.title}
        src={`https://www.youtube-nocookie.com/embed/${active.id}?autoplay=1&rel=0`}
        allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; web-share"
        referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />
      <a className="text-link film-fallback" href={`https://www.youtube.com/watch?v=${active.id}`}><IconBrandYoutube size={20} /> YouTube дээр үзэх</a>
    </Modal>}
  </div></section>;
}

export function FilmsPage(): ReactElement {
  return <><PageIntro label="PORTMEIRION UK" title="Portmeirion Films"><p>Цуглуулга, дизайнерууд, шаазангийн урлалын тухай албан ёсны бичлэгүүд.</p></PageIntro><FilmGallery /></>;
}