import { useState, type ReactElement } from 'react';
import { IconBrandFacebook, IconBrandInstagram, IconMenu2, IconShoppingBag, IconUser, IconX } from '@tabler/icons-react';
import { Button } from 'erxes-ui/components/button';
import { phoneHref, productById, shop, source } from './catalog';
import { CartContents, CartPage, OrdersPage } from './commerce';
import { AboutPage, Home } from './editorial';
import { InfoPage } from './info';
import { Catalog, ProductPage } from './shop';
import { count, StoreProvider, useStore } from './store';
import { ActionLink, Modal, PageIntro } from './ui';

const links = [
  ['/products', 'Бүтээгдэхүүн'],
  ['/about', 'Бидний тухай'],
  ['/contact#faq', 'Асуулт, хариулт'],
  ['/contact', 'Холбоо барих'],
] as const;

function Wordmark(): ReactElement {
  return <a className="wordmark" href="/" aria-label="БОЗА нүүр"><span>БОЗА</span><small>Үр тарианы ундаа</small></a>;
}

function Navigation({ path }: { path: string }): ReactElement {
  return <>{links.map(([href, label]) => <a href={href} key={href} aria-current={path === href ? 'page' : undefined}>{label}</a>)}</>;
}

function Header({ path }: { path: string }): ReactElement {
  const { state } = useStore();
  const [menu, setMenu] = useState(false);
  const [cart, setCart] = useState(false);
  const items = count(state.lines);
  return <>
    <div className="topline"><div className="wrap"><a href="/contact">БОЗА нэрийн дэлгүүр · Сансарын тунель</a><a href={phoneHref}>{shop.phone}</a></div></div>
    <header className="site-header">
      <div className="wrap header-inner"><Wordmark />
        <nav className="desktop-nav" aria-label="Үндсэн цэс"><Navigation path={path} /></nav>
        <div className="header-actions">
          <a className="icon-btn account-icon" href="/accounts/orders" aria-label="Миний захиалгууд"><IconUser size={21} stroke={1.55} /></a>
          <Button className="icon-btn bag-icon" variant="ghost" aria-label={`Сагс, ${items} бараа`} onClick={() => setCart(true)}><IconShoppingBag size={22} stroke={1.55} /><span key={items}>{items}</span></Button>
          <Button className="icon-btn menu-button" variant="ghost" aria-label="Цэс" aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? <IconX size={22} /> : <IconMenu2 size={22} />}</Button>
        </div>
      </div>
      {menu && <nav className="wrap mobile-nav" aria-label="Гар утасны цэс"><Navigation path={path} /><a href="/accounts/orders">Миний захиалгууд</a></nav>}
    </header>
    {cart && <Modal title="Таны сагс" close={() => setCart(false)} drawer><CartContents checkout={false} compact /></Modal>}
  </>;
}

function Footer(): ReactElement {
  return <footer className="site-footer"><div className="wrap">
    <div className="footer-grid">
      <div className="footer-brand"><Wordmark /><p>Өдөр тутмын үр тарианы ундаа.</p>
        <div className="social"><a href={shop.facebook} aria-label="BOZA Facebook"><IconBrandFacebook size={19} /></a>
          {shop.instagram && <a href={shop.instagram} aria-label="BOZA Instagram"><IconBrandInstagram size={19} /></a>}</div></div>
      <div><h2>Дэлгүүр</h2><Navigation path="" /><a href="/accounts/orders">Захиалгын төлөв</a></div>
      <div><h2>Холбоо барих</h2><address>{shop.address}<a href={phoneHref}>{shop.phone}</a><a href={`mailto:${shop.email}`}>{shop.email}</a></address></div>
    </div>
    <div className="footer-base"><span>© БОЗА Монгол</span><a href={source}>BOZA · Zochil</a></div>
  </div></footer>;
}

function Toast(): ReactElement {
  const { state } = useStore();
  return <div className="toast-region" role="status">{state.message && <div className="toast">{state.message}<a href="/shopping-cart">Сагс үзэх</a></div>}</div>;
}

function Route({ path }: { path: string }): ReactElement {
  if (path === '/') return <Home />;
  if (path === '/products' || path === '/category') return <Catalog />;
  if (path === '/about' || path === '/posts') return <AboutPage />;
  if (path === '/contact' || path === '/faq' || path === '/info') return <InfoPage />;
  if (path === '/account' || path === '/accounts/orders') return <OrdersPage />;
  if (path === '/shopping-cart' || path === '/checkout') return <CartPage checkout={path === '/checkout'} />;
  const detail = path.match(/^\/products\/(\d+)\/(\d+)$/);
  const product = detail ? productById(Number(detail[2])) : undefined;
  if (product && product.category === Number(detail?.[1])) return <ProductPage product={product} />;
  return <><PageIntro title="Хуудас олдсонгүй" /><div className="wrap section"><ActionLink href="/products">Бүтээгдэхүүн үзэх</ActionLink></div></>;
}

export function App({ path }: { path: string }): ReactElement {
  return <StoreProvider><a className="skip" href="#main">Үндсэн хэсэг рүү</a>
    <Header path={path} /><main id="main"><Route path={path} /></main>
    <Footer /><Toast />
  </StoreProvider>;
}
