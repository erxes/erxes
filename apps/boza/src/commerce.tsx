import { type ReactElement } from 'react';
import { IconArrowRight, IconShoppingBag, IconTrash } from '@tabler/icons-react';
import { Button } from 'erxes-ui/components/button';
import { money, phoneHref, productById, productPath, purchasable, source, titleOf, weight } from './catalog';
import { CheckoutInquiry } from './checkout';
import { deliveryFee, deliveryOptions } from './delivery';
import { Quantity, useStore } from './store';
import { ActionLink, PageIntro, Photo, TextLink } from './ui';

export function CartContents({ checkout, compact = false }: { checkout: boolean; compact?: boolean }): ReactElement {
  const { state, dispatch } = useStore();
  const entries = state.lines.flatMap((line) => {
    const product = productById(line.id);
    return product ? [{ product, quantity: line.quantity }] : [];
  });
  const subtotal = entries.reduce((sum, { product, quantity }) => sum + (product.price ?? 0) * quantity, 0);
  const estimate = deliveryOptions[0] ? deliveryFee(deliveryOptions[0], subtotal) : null;
  const eligible = entries.every(({ product, quantity }) => purchasable(product) && quantity <= (product.stock ?? 999));
  if (!entries.length) return <div className="empty"><IconShoppingBag size={36} stroke={1.4} /><h2>Сагс хоосон байна</h2>
    <ActionLink href="/products">Бүтээгдэхүүн үзэх <IconArrowRight size={17} /></ActionLink></div>;
  return <div className={`cart-layout${compact ? ' compact-cart' : ''}`}>
    <div className="cart-lines">
      {entries.map(({ product, quantity }) => <article className="cart-line" key={product.id}>
        <a className="cart-image" href={productPath(product)} tabIndex={-1} aria-hidden="true"><Photo url={product.images[0]} /></a>
        <div className="cart-name"><a href={productPath(product)}>{titleOf(product)}</a><small>{weight(product)}</small>
          <strong>{product.price === null ? 'Үнэ лавлах' : money(product.price * quantity)}</strong></div>
        <Quantity value={quantity} maximum={product.stock ?? 999} change={(next) => dispatch({ type: 'quantity', id: product.id, quantity: next })} />
        <Button className="icon-btn" variant="ghost" aria-label={`${titleOf(product)} хасах`} onClick={() => dispatch({ type: 'remove', id: product.id })}><IconTrash size={19} stroke={1.6} /></Button>
      </article>)}
    </div>
    <aside className="cart-summary"><h2>Сагсны дүн</h2>
      <div className="cart-total"><span>Барааны дүн</span><strong>{money(subtotal)}</strong></div>
      {!checkout && estimate !== null && <div className="cart-total"><span>Улаанбаатар хүргэлтийн тооцоо</span><strong>{money(estimate)}</strong></div>}
      {!eligible ? <p role="alert">Сагсан дахь бараа, тоо ширхэгээ шалгана уу.</p> : checkout ?
        <CheckoutInquiry subtotal={subtotal} items={entries.map(({ product, quantity }) => ({ name: product.name, price: product.price, quantity }))} /> :
        <ActionLink href="/checkout">Захиалга үргэлжлүүлэх <IconArrowRight size={17} /></ActionLink>}
      <TextLink href={compact ? '/shopping-cart' : '/contact#delivery'}>{compact ? 'Сагсыг бүтнээр үзэх' : 'Хүргэлтийн нөхцөл'}</TextLink>
    </aside>
  </div>;
}

export function CartPage({ checkout }: { checkout: boolean }): ReactElement {
  return <><PageIntro label="БОЗА" title={checkout ? 'Захиалгын лавлагаа' : 'Таны сагс'} />
    <section className="wrap section"><CartContents checkout={checkout} /></section></>;
}

export function OrdersPage(): ReactElement {
  return <><PageIntro label="БОЗА" title="Миний захиалгууд" />
    <section className="wrap section order-links">
      <p>БОЗА-гийн дэлгүүрийн бүртгэлээр нэвтэрч, өмнөх захиалгын төлөвөө шалгана уу.</p>
      <ActionLink href={`${source}/accounts/orders`}>Захиалгын түүх <IconArrowRight size={17} /></ActionLink>
      <TextLink href={phoneHref}>Дэлгүүрээс лавлах</TextLink>
    </section>
  </>;
}
