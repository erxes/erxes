import { useEffect, useState, type ReactElement } from 'react';
import { IconArrowRight, IconBrandFacebook, IconBrandInstagram, IconBrandYoutube, IconHeart, IconMenu2, IconSearch, IconShoppingBag, IconUser } from '@tabler/icons-react';
import { Button } from 'erxes-ui/components/button';
import { Input } from 'erxes-ui/components/input';
import { collections, collectionPath, email, facebook, getProduct, lifestyles, locations, phone, phoneHref, productPath, shop, stories } from './catalog';
import { AccountPage, CartPage } from './commerce';
import { AboutPage, CollectionGallery, GuidePage, guides, Home, InfoPage, JournalPage, LifestyleGallery, StoryPage } from './editorial';
import { FilmsPage } from './home-discovery';
import { CatalogPage, ProductPage, WishlistPage } from './shop';
import { StoreProvider, useStore } from './store';
import { ActionLink, PageIntro } from './ui';

const navigation = [
  ['/collections', 'Цуглуулгууд'], ['/products', 'Дэлгүүр'], ['/lifestyle', 'Гэрийн хэв маяг'],
  ['/gifts', 'Бэлэг'], ['/posts', 'Нийтлэл'], ['/videos', 'Бичлэг'],
] as const;

function Wordmark(): ReactElement {
  return <a className="wordmark" href="/" aria-label="Portmeirion Mongolia нүүр"><span>Portmeirion</span><small>MONGOLIA</small></a>;
}

function Header({ path }: { path: string }): ReactElement {
  const { count } = useStore();
  const [search, setSearch] = useState(false);
  const [menu, setMenu] = useState(false);
  return <>
    <a className="skip" href="#main">Агуулга руу шилжих</a>
    <div className="topline"><div className="wrap"><a href="/info#stores">Shangri-La Mall · 2 давхар</a><a href={phoneHref(phone)}>{phone}</a></div></div>
    <header className="site-header"><div className="wrap header-inner">
      <Wordmark />
      <nav className="desktop-nav" aria-label="Үндсэн цэс">{navigation.map(([href, title]) => <a href={href} key={href} aria-current={path === href || path.startsWith(href + '/') ? 'page' : undefined}>{title}</a>)}</nav>
      <div className="header-actions">
        <Button type="button" className="icon-btn" variant="ghost" aria-label="Хайх" aria-expanded={search} aria-controls="header-search" onClick={() => { setMenu(false); setSearch(!search); }}><IconSearch size={22} stroke={1.4} /></Button>
        <a className="icon-btn" href="/wishlist" aria-label="Хадгалсан бараа"><IconHeart size={22} stroke={1.4} /></a>
        <a className="icon-btn account-icon" href="/account" aria-label="Бүртгэл"><IconUser size={21} stroke={1.4} /></a>
        <a className="icon-btn bag-icon" href="/shopping-cart" aria-label={`Сагс, ${count} бараа`}><IconShoppingBag size={21} stroke={1.4} /><span>{count}</span></a>
        <Button type="button" className="icon-btn menu-button" variant="ghost" aria-label="Цэс" aria-controls="mobile-nav" aria-expanded={menu} onClick={() => { setSearch(false); setMenu(!menu); }}><IconMenu2 size={22} stroke={1.4} /></Button>
      </div>
    </div>
    {search && <form className="wrap header-search" id="header-search" action="/products" role="search">
      <Input autoFocus required maxLength={100} name="q" type="search" className="store-input" placeholder="Барааны нэр эсвэл цуглуулга" aria-label="Бараа хайх" />
      <Button type="submit" className="action solid" variant="ghost">Хайх <IconArrowRight size={17} /></Button>
    </form>}
    {menu && <nav id="mobile-nav" className="wrap mobile-nav" aria-label="Гар утасны цэс">
      {navigation.map(([href, title]) => <a href={href} key={href}>{title}</a>)}<a href="/account">Миний бүртгэл</a><a href="/info">Үйлчилгээ ба холбоо</a>
    </nav>}</header>
  </>;
}

function Footer(): ReactElement {
  return <footer className="site-footer"><div className="wrap">
    <div className="footer-grid">
      <div><Wordmark /><p>The Art of Beautiful Living</p><div className="social">
        <a href={facebook} aria-label="Facebook"><IconBrandFacebook size={19} /></a>
        {shop.instagram && <a href={shop.instagram} aria-label="Instagram"><IconBrandInstagram size={19} /></a>}
        {shop.youtube && <a href={shop.youtube} aria-label="YouTube"><IconBrandYoutube size={20} /></a>}
      </div></div>
      <div><h2>Дэлгүүр</h2>{navigation.map(([href, title]) => <a href={href} key={href}>{title}</a>)}</div>
      <div><h2>Үйлчилгээ</h2><a href="/about">Бидний тухай</a><a href="/info#delivery">Хүргэлт</a><a href="/info#payment">Төлбөр, баримт</a><a href="/account">Захиалгын түүх</a><a href="/info#faq">Түгээмэл асуулт</a></div>
      <div><h2>Portmeirion Mongolia</h2><address>{locations.map((location) => <a key={location.title} href="/info#stores">{location.title}</a>)}
        <a href={phoneHref(phone)}>{phone}</a><a href={`mailto:${email}`}>{email}</a>
      </address></div>
    </div>
    <div className="footer-base"><span>© Portmeirion Mongolia</span><a href="/info">Холбоо барих</a></div>
  </div></footer>;
}

function NotFound(): ReactElement {
  return <><PageIntro title="Хуудас олдсонгүй" /><div className="wrap section"><ActionLink href="/products">Бүтээгдэхүүн үзэх <IconArrowRight size={17} /></ActionLink></div></>;
}

function Route({ path, clock }: { path: string; clock: number }): ReactElement {
  if (path === '/') return <Home clock={clock} />;
  if (path === '/products' || path === '/saled-products' || path === '/gifts') return <CatalogPage clock={clock} sale={path === '/saled-products'} gift={path === '/gifts'} />;
  if (path === '/collections' || path === '/category') return <><PageIntro label="DISTINCTIVE DESIGNS" title="The Collections" /><section className="wrap section"><CollectionGallery full /></section></>;
  if (path === '/lifestyle') return <><PageIntro label="PORTMEIRION AT HOME" title="Set the Scene" /><section className="wrap section"><LifestyleGallery /></section></>;
  if (path === '/about') return <AboutPage />;
  if (path === '/posts') return <JournalPage />;
  if (path === '/videos') return <FilmsPage />;
  if (['/info', '/contact', '/faq'].includes(path)) return <InfoPage />;
  if (path === '/shopping-cart' || path === '/checkout') return <CartPage checkout={path === '/checkout'} clock={clock} />;
  if (path === '/account' || path === '/accounts/orders') return <AccountPage />;
  if (path === '/wishlist') return <WishlistPage clock={clock} />;
  const part = path.split('/').at(-1);
  if (path.startsWith('/products/')) {
    const product = getProduct(Number(part));
    if (product && productPath(product) === path) return <ProductPage product={product} clock={clock} />;
  }
  if (path.startsWith('/collections/')) {
    const collection = collections.find(({ slug }) => slug === part);
    if (collection && collectionPath(collection.slug) === path) return <CatalogPage clock={clock} collection={collection} />;
  }
  if (path.startsWith('/lifestyle/')) {
    const lifestyle = lifestyles.find(({ slug }) => slug === part);
    if (lifestyle) return <CatalogPage clock={clock} lifestyle={lifestyle} gift={lifestyle.slug === 'gifting'} />;
  }
  if (path.startsWith('/posts/')) {
    const story = stories.find(({ id }) => id === Number(part));
    if (story) return <StoryPage story={story} />;
  }
  if (path.startsWith('/journal/')) {
    const guide = guides.find(({ slug }) => slug === part);
    if (guide) return <GuidePage guide={guide} />;
  }
  return <NotFound />;
}

function Toast(): ReactElement {
  const { message } = useStore();
  return <div className="toast-region" aria-live="polite">{message && <div className="toast">{message} <a href="/shopping-cart">Сагс үзэх</a></div>}</div>;
}

export function App({ path, renderClock }: { path: string; renderClock: number }): ReactElement {
  const [clock, setClock] = useState(renderClock);
  useEffect((): (() => void) => {
    const update = (): void => setClock(Date.now());
    update();
    const timer = window.setInterval(update, 60000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect((): (() => void) | undefined => {
    if (!window.IntersectionObserver || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('arrived');
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.1 });
    document.querySelectorAll('main .section-title').forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);
  return <StoreProvider><Header path={path} /><main id="main"><Route path={path} clock={clock} /></main><Footer /><Toast /></StoreProvider>;
}