import { useState, type ReactElement } from 'react';
import { IconArrowRight, IconBrandFacebook, IconBrandInstagram, IconHeart, IconMenu2, IconSearch, IconShoppingBag, IconUser, IconX } from '@tabler/icons-react';
import { Button } from 'erxes-ui/components/button';
import { Input } from 'erxes-ui/components/input';
import { brands, email, facebook, getProduct, origin, phone, phoneHref, populatedCategories, shop } from './catalog';
import { AccountPage, CartPage, CartContents } from './commerce';
import { AboutPage, BrandGallery, Categories, Home, Inspiration } from './editorial';
import { InfoPage } from './info';
import { CatalogPage, ProductPage, WishlistPage } from './shop';
import { StoreProvider, useStore } from './store';
import { ActionLink, Modal, PageIntro, Photo } from './ui';

const navigation = [
  ['/products', 'Дэлгүүр'],
  ['/category', 'Ангилал'],
  ['/brands', 'Брэндүүд'],
  ['/inspiration', 'Санаа авах'],
  ['/about', 'Бидний тухай'],
] as const;

function Wordmark(): ReactElement {
  return <a className="wordmark" href="/" aria-label="Mandala Plant Depot нүүр">
    <Photo url={shop.logo} /><span>Mandala<small>Plant Depot</small></span>
  </a>;
}

function NavLinks({ path }: { path: string }): ReactElement {
  return <>{navigation.map(([href, label]) => <a key={href} href={href} aria-current={path === href ? 'page' : undefined}>{label}</a>)}</>;
}

function Header({ path, clock }: { path: string; clock: number }): ReactElement {
  const { count } = useStore();
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const [cart, setCart] = useState(false);
  return <>
    <div className="topline"><div className="wrap"><a href="/contact">River Tower · 1-р давхар</a><a href="/info#delivery">Хүргэлт ба үйлчилгээ</a></div></div>
    <header className="site-header">
      <div className="wrap header-inner"><Wordmark />
        <nav className="desktop-nav" aria-label="Үндсэн цэс"><NavLinks path={path} /></nav>
        <div className="header-actions">
          <Button className="icon-btn" variant="ghost" aria-label="Хайх" aria-expanded={search} onClick={() => { setSearch(!search); setMenu(false); }}><IconSearch size={20} stroke={1.55} /></Button>
          <a className="icon-btn" href="/wishlist" aria-label="Хадгалсан бүтээгдэхүүн"><IconHeart size={20} stroke={1.55} /></a>
          <a className="icon-btn account-icon" href="/account" aria-label="Миний захиалгууд"><IconUser size={20} stroke={1.55} /></a>
          <Button className="icon-btn bag-icon" variant="ghost" aria-label={`Сагс, ${count} бараа`} onClick={() => setCart(true)}><IconShoppingBag size={20} stroke={1.55} /><span key={count}>{count}</span></Button>
          <Button className="icon-btn menu-button" variant="ghost" aria-label="Цэс" aria-expanded={menu} onClick={() => { setMenu(!menu); setSearch(false); }}>{menu ? <IconX size={21} /> : <IconMenu2 size={21} />}</Button>
        </div>
      </div>
      {menu && <nav className="wrap mobile-nav" aria-label="Гар утасны цэс"><NavLinks path={path} /><a href="/account">Миний захиалгууд</a></nav>}
      {search && <form className="wrap header-search" action="/products" role="search">
        <Input autoFocus type="search" className="store-input" aria-label="Каталог хайх" name="q" maxLength={100} placeholder="Нэр, брэнд, кодоор хайх…" required />
        <Button type="submit" className="action solid" variant="ghost">Хайх <IconArrowRight size={17} /></Button>
      </form>}
    </header>
    {cart && <Modal title="Таны сагс" close={() => setCart(false)} drawer><CartContents clock={clock} checkout={false} compact /></Modal>}
  </>;
}

function Footer(): ReactElement {
  return <footer className="site-footer"><div className="wrap">
    <div className="footer-grid">
      <div><Wordmark /><p>Ургамал, орон зай, дизайны төгс зохицол.</p><div className="social">
        <a href={facebook} aria-label="Facebook"><IconBrandFacebook size={18} /></a>
        {shop.instagram && <a href={shop.instagram} aria-label="Instagram"><IconBrandInstagram size={18} /></a>}
      </div></div>
      <div><h2>Дэлгүүр</h2>{populatedCategories.filter(({ parent }) => parent === null).map(({ id, name }) => <a key={id} href={`/products?category=${id}`}>{name}</a>)}</div>
      <div><h2>Брэндүүд</h2>{brands.map(({ id, name }) => <a key={id} href={`/products?brand=${id}`}>{name}</a>)}
        <a href="/about">Бидний тухай</a><a href="/inspiration">Санаа авах</a></div>
      <div><h2>Холбоо барих</h2><address>{shop.address}<a href={phoneHref(phone)}>{phone}</a><a href={`mailto:${email}`}>{email}</a></address>
        <a href="/info#delivery">Хүргэлт ба төлбөр</a><a href="/info#returns">Үйлчилгээний нөхцөл</a></div>
    </div>
    <div className="footer-base"><span>© Mandala Plant Depot</span><a href={origin}>plantdepot.mn</a></div>
  </div></footer>;
}

function Toast(): ReactElement {
  const { message } = useStore();
  return <div className="toast-region" role="status">{message && <div className="toast">{message}<a href="/shopping-cart">Сагс үзэх</a></div>}</div>;
}

function Route({ path, clock }: { path: string; clock: number }): ReactElement {
  if (path === '/') return <Home clock={clock} />;
  if (path === '/products' || path === '/saled-products') return <CatalogPage clock={clock} sale={path === '/saled-products'} />;
  if (path === '/category') return <Categories standalone />;
  if (path === '/brands') return <BrandGallery standalone />;
  if (path === '/inspiration' || path === '/posts' || path === '/videos') return <Inspiration standalone />;
  if (path === '/about') return <AboutPage />;
  if (['/info', '/contact', '/faq'].includes(path)) return <InfoPage />;
  if (path === '/shopping-cart' || path === '/checkout') return <CartPage clock={clock} checkout={path === '/checkout'} />;
  if (path === '/account' || path === '/accounts/orders') return <AccountPage />;
  if (path === '/wishlist') return <WishlistPage clock={clock} />;
  const detail = path.match(/^\/products\/\d+\/(\d+)$/);
  const product = detail ? getProduct(Number(detail[1])) : undefined;
  if (product) return <ProductPage product={product} clock={clock} />;
  return <><PageIntro title="Хуудас олдсонгүй" /><div className="wrap section"><ActionLink href="/products">Дэлгүүр үзэх</ActionLink></div></>;
}

export function App({ path, renderClock }: { path: string; renderClock: number }): ReactElement {
  return <StoreProvider><a className="skip" href="#main">Үндсэн хэсэг рүү</a>
    <Header path={path} clock={renderClock} /><main id="main"><Route path={path} clock={renderClock} /></main>
    <Footer /><Toast />
  </StoreProvider>;
}
