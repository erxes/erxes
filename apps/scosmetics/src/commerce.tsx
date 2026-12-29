import { type ReactElement } from 'react';
import { IconArrowRight, IconShoppingBag, IconTrash } from '@tabler/icons-react';
import { Button } from 'erxes-ui/components/button';
import { eligible, money, offerPrice, phoneHref, productLine, productPath, source } from './catalog';
import { CheckoutInquiry } from './checkout';
import { Quantity, resolveLine, useStore } from './store';
import { ActionLink, PageIntro, Photo, TextLink } from './ui';

export function CartContents({ checkout, clock, compact = false }: { checkout: boolean; clock: number; compact?: boolean }): ReactElement {
  const { state, dispatch } = useStore();
  const entries = state.lines.flatMap((line) => {
    const item = resolveLine(line);
    return item ? [{ ...item, line, price: offerPrice(item.offer, clock).current }] : [];
  });
  const subtotal = entries.reduce((sum, { price, line }) => sum + (price ?? 0) * line.quantity, 0);
  const ready = entries.every(({ product, offer, line, price }) => eligible(product, offer) && price !== null && line.quantity <= (offer.stock ?? 999));
  if (!entries.length) return <div className="empty"><IconShoppingBag size={36} stroke={1.4} /><h2>Сагс хоосон байна.</h2>
    <ActionLink href="/products">Бүтээгдэхүүн үзэх <IconArrowRight size={17} /></ActionLink></div>;
  return <div className={`cart-layout${compact ? ' compact-cart' : ''}`}>
    <div className="cart-lines">
      {entries.map(({ product, offer, line, price }) => <article className="cart-line" key={`${line.id}-${line.variant}`}>
        <a className="cart-image" href={productPath(product)} tabIndex={-1} aria-hidden="true"><Photo url={offer.image ?? product.image} /></a>
        <div className="cart-name"><a href={productPath(product)}>{productLine(product, offer)}</a>
          <strong>{price === null ? 'Үнэ лавлах' : money(price * line.quantity)}</strong></div>
        <Quantity value={line.quantity} minimum={product.minimum} maximum={offer.stock ?? 999} change={(quantity) => dispatch({
          type: 'quantity', line: { ...line, quantity },
        })} />
        <Button className="icon-btn" variant="ghost" aria-label={`${product.name} хасах`} onClick={() => dispatch({ type: 'remove', line })}><IconTrash size={19} stroke={1.6} /></Button>
      </article>)}
    </div>
    <aside className="cart-summary"><h2>Сагсны дүн</h2>
      <div className="cart-total"><span>Барааны дүн</span><strong>{money(subtotal)}</strong></div>
      {!ready ? <p role="alert">Сагсан дахь бараа, тоо ширхэгээ шалгана уу.</p> : checkout ?
        <CheckoutInquiry subtotal={subtotal} items={entries.map(({ product, offer, line, price }) => ({ name: productLine(product, offer), price, quantity: line.quantity }))} /> :
        <ActionLink href="/checkout">Захиалга үргэлжлүүлэх <IconArrowRight size={17} /></ActionLink>}
      <TextLink href={compact ? '/shopping-cart' : '/contact#delivery'}>{compact ? 'Сагсыг бүтнээр үзэх' : 'Хүргэлтийн нөхцөл'}</TextLink>
    </aside>
  </div>;
}

export function CartPage({ checkout, clock }: { checkout: boolean; clock: number }): ReactElement {
  return <><PageIntro label="S cosmetics" title={checkout ? 'Захиалгын лавлагаа' : 'Таны сагс'} />
    <section className="wrap section"><CartContents checkout={checkout} clock={clock} /></section></>;
}

export function OrdersPage(): ReactElement {
  return <><PageIntro label="S cosmetics" title="Миний захиалгууд" />
    <section className="wrap section order-links">
      <p>S cosmetics-ийн дэлгүүрийн бүртгэлээр нэвтэрч, өмнөх захиалгын төлөвөө шалгана уу.</p>
      <ActionLink href={`${source}/accounts/orders`}>Захиалгын түүх <IconArrowRight size={17} /></ActionLink>
      <TextLink href={phoneHref}>Дэлгүүрээс лавлах</TextLink>
    </section>
  </>;
}
