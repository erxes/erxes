import { useState, type ReactElement } from 'react';
import { IconBrandFacebook, IconBrandInstagram, IconMenu2, IconSearch, IconShoppingBag, IconUser, IconX } from '@tabler/icons-react';
import { Button } from 'erxes-ui/components/button';
import { Input } from 'erxes-ui/components/input';
import { brandById, categoryById, phoneHref, photography, productById, shop, source, type ProductDetail } from './catalog';
import { CartContents, CartPage, OrdersPage } from './commerce';
import { BrandGallery, BrandPage, Home } from './editorial';
import { InfoPage } from './info';
import { Catalog, ProductPage } from './shop';
import { StoreProvider, useStore } from './store';
import { ActionLink, Modal, PageIntro, Photo } from './ui';

const links = [
  ['/products', 'Бүтээгдэхүүн'],
  ['/brands', 'Брэндүүд'],
  ['/products/265906', 'Арьс арчилгаа'],
  ['/products/265902', 'Нүүр будалт'],
  ['/products/105403', 'Үс арчилгаа'],
] as const;

function Wordmark(): ReactElement {
  return <a className="wordmark" href="/" aria-label="S cosmetics нүүр"><span className="wordmark-s">S</span><span className="wordmark-name">COSMETICS</span></a>;
}

function Navigation({ path }: { path: string }): ReactElement {
  return <>{links.map(([href, label]) => <a href={href} key={href} aria-current={path === href ? 'page' : undefined}>{label}</a>)}</>;
}

function Header({ path, clock }: { path: string; clock: number }): ReactElement {
  const { state } = useStore();
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const [cart, setCart] = useState(false);
  const count = state.lines.reduce((sum, { quantity }) => sum + quantity, 0);
  return <>
    <div className="topline"><div className="wrap"><a href="/contact">Дэлгүүрийн салбарууд</a><a href={phoneHref}>{shop.phone}</a></div></div>
    <header className="site-header"><div className="wrap header-inner">
      <Wordmark /><nav className="desktop-nav" aria-label="Үндсэн цэс"><Navigation path={path} /></nav>
      <div className="header-actions">
        <Button className="icon-btn" variant="ghost" aria-label="Хайх" aria-expanded={search} onClick={() => { setSearch(!search); setMenu(false); }}><IconSearch size={20} stroke={1.55} /></Button>
        <a className="icon-btn account-icon" href="/accounts/orders" aria-label="Миний захиалгууд"><IconUser size={20} stroke={1.55} /></a>
        <Button className="icon-btn bag-icon" variant="ghost" aria-label={`Сагс, ${count} бараа`} onClick={() => setCart(true)}><IconShoppingBag size={21} stroke={1.55} /><span key={count}>{count}</span></Button>
        <Button className="icon-btn menu-button" variant="ghost" aria-label="Цэс" aria-expanded={menu} onClick={() => { setMenu(!menu); setSearch(false); }}>{menu ? <IconX size={21} /> : <IconMenu2 size={21} />}</Button>
      </div>
    </div>
      {menu && <nav className="wrap mobile-nav" aria-label="Гар утасны цэс"><Navigation path={path} /><a href="/accounts/orders">Миний захиалгууд</a></nav>}
      {search && <form className="wrap header-search" action="/products" role="search">
        <Input autoFocus type="search" className="store-input" aria-label="Каталог хайх" name="q" maxLength={100} placeholder="Нэр, брэнд, кодоор хайх…" required />
        <Button type="submit" className="action solid" variant="ghost">Хайх</Button>
      </form>}
    </header>
    {cart && <Modal title="Таны сагс" close={() => setCart(false)} drawer><CartContents checkout={false} clock={clock} compact /></Modal>}
  </>;
}

function Footer(): ReactElement {
  return <footer className="site-footer"><div className="wrap">
    <div className="footer-grid">
      <div><Wordmark /><p>Дэлхийн гоо сайхны брэндүүдийг нэг дороос.</p>
        <div className="social"><a href={shop.instagram} aria-label="S cosmetics Instagram"><IconBrandInstagram size={19} /></a>
          <a href={shop.facebook} aria-label="S cosmetics Facebook"><IconBrandFacebook size={19} /></a></div>
      </div>
      <div><h2>Дэлгүүр</h2><Navigation path="" /></div>
      <div><h2>Үйлчилгээ</h2><a href="/about">Бидний тухай</a><a href="/contact#delivery">Хүргэлт, төлбөр</a><a href="/contact#terms">Үйлчилгээний нөхцөл</a><a href="/accounts/orders">Захиалгын төлөв</a></div>
      <div><h2>Холбоо барих</h2><a href="/contact">Салбаруудын хаяг</a><a href={phoneHref}>{shop.phone}</a><a href={`mailto:${shop.email}`}>{shop.email}</a></div>
    </div><div className="footer-base"><span>© S cosmetics</span><a href={source}>scosmetics.mn</a></div>
  </div></footer>;
}

function Toast(): ReactElement {
  const { state } = useStore();
  return <div className="toast-region" role="status">{state.message && <div className="toast">{state.message}<a href="/shopping-cart">Сагс үзэх</a></div>}</div>;
}

function Route({ path, clock, detail }: { path: string; clock: number; detail?: ProductDetail }): ReactElement {
  if (path === '/') return <Home clock={clock} />;
  if (path === '/products' || path === '/category' || path === '/saled-products') return <Catalog clock={clock} sale={path === '/saled-products'} />;
  if (path === '/brands') return <BrandGallery standalone />;
  if (path === '/about') return <><PageIntro label="S cosmetics" title="Бидний тухай" /><section className="wrap section about">
    <Photo url={photography.about} alt="S cosmetics" /><div><h2>S cosmetics</h2><p>{shop.description}</p><ActionLink href="/brands">Брэндүүдтэй танилцах</ActionLink></div>
  </section></>;
  if (path === '/contact' || path === '/info' || path === '/faq') return <InfoPage />;
  if (path === '/account' || path === '/accounts/orders') return <OrdersPage />;
  if (path === '/shopping-cart' || path === '/checkout') return <CartPage checkout={path === '/checkout'} clock={clock} />;
  const detailPath = path.match(/^\/products\/(\d+)\/(\d+)$/);
  const product = detailPath ? productById(Number(detailPath[2])) : undefined;
  if (product && product.category === Number(detailPath?.[1])) return <ProductPage product={product} detail={detail} clock={clock} />;
  const category = path.match(/^\/products\/(\d+)$/)?.[1];
  if (category && categoryById(Number(category))) return <Catalog category={Number(category)} clock={clock} />;
  const brand = path.match(/^\/brands\/(\d+)$/)?.[1];
  if (brand && brandById(Number(brand))) return <BrandPage id={Number(brand)} clock={clock} />;
  return <><PageIntro title="Хуудас олдсонгүй" /><div className="wrap section"><ActionLink href="/products">Бүтээгдэхүүн үзэх</ActionLink></div></>;
}

export function App({ path, clock, detail }: { path: string; clock: number; detail?: ProductDetail }): ReactElement {
  return <StoreProvider><a className="skip" href="#main">Үндсэн хэсэг рүү</a>
    <Header path={path} clock={clock} /><main id="main"><Route path={path} clock={clock} detail={detail} /></main>
    <Footer /><Toast />
  </StoreProvider>;
}
