import { useEffect, useState, type ReactElement } from 'react';
import { IconArrowRight, IconBrandFacebook, IconHeart, IconMenu2, IconSearch, IconShoppingBag, IconUser } from '@tabler/icons-react';
import { Button } from 'erxes-ui/components/button';
import { Input } from 'erxes-ui/components/input';
import { brands, brandPath, email, facebook, getProduct, phone, phoneHref, productPath, shop, stories } from './catalog';
import { AccountPage, CartPage } from './commerce';
import { AboutPage, BrandGallery, Categories, Home, InfoPage, JournalPage, StoryPage } from './editorial';
import { CatalogPage, ProductPage, WishlistPage } from './shop';
import { StoreProvider, useStore } from './store';
import { ActionLink, PageIntro } from './ui';

const navigation = [
  ['/products', 'Дэлгүүр'], ['/brands', 'Брэндүүд'], ['/category', 'Ангилал'], ['/bundles', 'Багц'], ['/posts', 'Мэдээ'],
] as const;

function Wordmark(): ReactElement {
  return <a className="wordmark" href="/" aria-label="MonCream нүүр"><img src="/media/logo.webp" alt="MonCream" width={204} height={46} /></a>;
}

function Header({ path }: { path: string }): ReactElement {
  const { count } = useStore();
  const [search, setSearch] = useState(false);
  const [menu, setMenu] = useState(false);
  return <>
    <a className="skip" href="#main">Агуулга руу шилжих</a>
    <div className="topline"><div className="wrap"><a href="/about">THREE BRANDS. ONE HOME.</a><a href={phoneHref(phone)}>{phone}</a></div></div>
    <header className="site-header"><div className="wrap header-inner">
      <Wordmark />
      <nav className="desktop-nav" aria-label="Үндсэн цэс">{navigation.map(([href, title]) => <a href={href} key={href} aria-current={path === href || path.startsWith(href + '/') ? 'page' : undefined}>{title}</a>)}</nav>
      <div className="header-actions">
        <Button type="button" className="icon-btn" variant="ghost" aria-label="Хайх" aria-expanded={search} onClick={() => { setMenu(false); setSearch(!search); }}><IconSearch size={22} stroke={1.4} /></Button>
        <a className="icon-btn" href="/wishlist" aria-label="Хадгалсан бараа"><IconHeart size={22} stroke={1.4} /></a>
        <a className="icon-btn account-icon" href="/account" aria-label="Бүртгэл"><IconUser size={21} stroke={1.4} /></a>
        <a className="icon-btn bag-icon" href="/shopping-cart" aria-label={`Сагс, ${count} бараа`}><IconShoppingBag size={21} stroke={1.4} /><span>{count}</span></a>
        <Button type="button" className="icon-btn menu-button" variant="ghost" aria-label="Цэс" aria-expanded={menu} onClick={() => { setSearch(false); setMenu(!menu); }}><IconMenu2 size={22} stroke={1.4} /></Button>
      </div>
    </div>
    {search && <form className="wrap header-search" action="/products" role="search">
      <Input autoFocus required maxLength={100} name="q" type="search" className="store-input" placeholder="Барааны нэр эсвэл цуглуулга" aria-label="Бараа хайх" />
      <Button type="submit" className="action solid" variant="ghost">Хайх <IconArrowRight size={17} /></Button>
    </form>}
    {menu && <nav className="wrap mobile-nav" aria-label="Гар утасны цэс">
      {navigation.map(([href, title]) => <a href={href} key={href}>{title}</a>)}<a href="/account">Миний бүртгэл</a><a href="/info">Үйлчилгээ ба холбоо</a>
    </nav>}</header>
  </>;
}

function Footer(): ReactElement {
  return <footer className="site-footer"><div className="wrap">
    <div className="footer-grid">
      <div><Wordmark /><p>Three Brands. One Home.</p><div className="social"><a href={facebook} aria-label="Facebook"><IconBrandFacebook size={19} /></a></div></div>
      <div><h2>Брэндүүд</h2>{brands.map(({ slug, title }) => <a href={brandPath(slug)} key={slug}>{title}</a>)}</div>
      <div><h2>Үйлчилгээ</h2><a href="/about">Бидний тухай</a><a href="/info#delivery">Хүргэлт</a><a href="/info#payment">Төлбөр, баримт</a><a href="/info#returns">Буцаалт</a><a href="/account">Захиалгын түүх</a><a href="/posts">Зөвлөгөө</a></div>
      <div><h2>MonCream</h2><address><span>{shop.address}</span><a href={phoneHref(phone)}>{phone}</a><a href={`mailto:${email}`}>{email}</a></address></div>
    </div>
    <div className="footer-base"><span>© MonCream</span><a href="/info">Холбоо барих</a></div>
  </div></footer>;
}

function Route({ path, clock }: { path: string; clock: number }): ReactElement {
  if (path === '/') return <Home clock={clock} />;
  if (path === '/products' || path === '/saled-products' || path === '/bundles') return <CatalogPage clock={clock} sale={path === '/saled-products'} bundles={path === '/bundles'} />;
  if (path === '/brands') return <><PageIntro label="MONCREAM" title="Брэндүүдээ танин мэдээрэй" /><section className="wrap section"><BrandGallery /></section></>;
  if (path === '/category') return <><PageIntro label="MONCREAM" title="Ангилал" /><section className="wrap section"><Categories /></section></>;
  if (path === '/about') return <AboutPage />;
  if (path === '/posts' || path === '/videos') return <JournalPage />;
  if (['/info', '/contact', '/faq'].includes(path)) return <InfoPage />;
  if (path === '/shopping-cart' || path === '/checkout') return <CartPage checkout={path === '/checkout'} clock={clock} />;
  if (path === '/account' || path === '/accounts/orders') return <AccountPage />;
  if (path === '/wishlist') return <WishlistPage clock={clock} />;
  const part = path.split('/').at(-1);
  if (path.startsWith('/products/')) {
    const product = getProduct(Number(part));
    if (product && productPath(product) === path) return <ProductPage product={product} clock={clock} />;
  }
  if (path.startsWith('/brands/')) {
    const brand = brands.find(({ slug }) => slug === part);
    if (brand && brandPath(brand.slug) === path) return <CatalogPage clock={clock} brand={brand} />;
  }
  if (path.startsWith('/posts/')) {
    const story = stories.find(({ id }) => id === Number(part));
    if (story) return <StoryPage story={story} />;
  }
  return <><PageIntro title="Хуудас олдсонгүй" /><div className="wrap section"><ActionLink href="/products">Бүтээгдэхүүн үзэх <IconArrowRight size={17} /></ActionLink></div></>;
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