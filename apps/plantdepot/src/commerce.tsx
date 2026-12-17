import { type ReactElement } from 'react';
import { IconArrowLeft, IconArrowRight, IconShoppingBag, IconTrash } from '@tabler/icons-react';
import { Button } from 'erxes-ui/components/button';
import { available, money, origin, phone, phoneHref, productPath, publicPrice } from './catalog';
import { CheckoutInquiry } from './checkout';
import { deliveryStartingFee } from './delivery';
import { findLine, Quantity, useStore } from './store';
import { ActionLink, PageIntro, Photo, TextLink } from './ui';

export function CartContents({ checkout, clock, compact = false }: { checkout: boolean; clock: number; compact?: boolean }): ReactElement {
  const { lines, setQuantity, remove } = useStore();
  const entries = lines.flatMap((line) => {
    const item = findLine(line);
    if (!item) return [];
    return [{ ...item, line, price: publicPrice(item.option, clock).current }];
  });
  const total = entries.reduce((sum, row) => sum + (row.price ?? 0) * row.line.quantity, 0);
  const eligible = entries.every(({ product, option, line }) => available(product, option) && line.quantity <= (option.stock ?? 999));

  if (!entries.length) return <div className="empty"><IconShoppingBag size={36} /><h2>Сагс хоосон байна</h2><ActionLink href="/products">Бүтээгдэхүүн үзэх <IconArrowRight size={17} /></ActionLink></div>;

  return <>
    <div className={`cart-layout${compact ? ' compact-cart' : ''}`}><div className="cart-lines">
      {entries.map(({ product, option, line, price }) => <article className="cart-line" key={`${line.id}-${line.variant}`}>
        <a className="cart-photo" href={productPath(product)}><Photo url={'image' in option ? option.image ?? product.images[0] : product.images[0]} alt={product.name} /></a>
        <div className="cart-name"><a href={productPath(product)}>{product.name}</a>
          {option !== product && <small>{option.name}</small>}<strong>{price === null ? 'Үнэ лавлах' : money(price)}</strong>
          {line.quantity > (option.stock ?? 999) && <small className="out">Тоо ширхэгийг шинэчилнэ үү.</small>}
        </div>
        <Quantity value={line.quantity} minimum={product.minimum} maximum={option.stock ?? 999} change={(quantity) => setQuantity(line, quantity)} />
        <Button className="icon-btn" variant="ghost" aria-label={`${product.name} хасах`} onClick={() => remove(line)}><IconTrash size={19} /></Button>
      </article>)}
    </div><aside className="cart-summary">
      <h2>Сагсны дүн</h2>
      <div className="total"><span>Барааны дүн</span><strong>{money(total)}</strong></div>
      {!checkout && deliveryStartingFee !== null && <div className="total"><a href="/info#delivery">Хүргэлтийн нөхцөл</a><strong>{money(deliveryStartingFee)}-с</strong></div>}
      <p>Барааны нөөц болон хүргэлтийн төлбөрийг дэлгүүр баталгаажуулна.</p>
      {!eligible ? <p className="out">Сагсан дахь тоо ширхэгээ шинэчилнэ үү.</p> : checkout ?
        <CheckoutInquiry total={total} items={entries.map(({ product, option, line, price }) => ({ name: [product.name.trim(), option === product ? product.sku : option.name, option === product ? null : option.sku].filter(Boolean).join(' · '), price, quantity: line.quantity }))} /> :
        <ActionLink href="/checkout">Захиалга лавлах <IconArrowRight size={17} /></ActionLink>}
    </aside></div>
    {!compact && <a className="text-link back-link" href={checkout ? '/shopping-cart' : '/products'}><IconArrowLeft size={17} />{checkout ? 'Сагс руу буцах' : 'Үргэлжлүүлэн үзэх'}</a>}
  </>;
}

export function CartPage({ checkout, clock }: { checkout: boolean; clock: number }): ReactElement {
  return <><PageIntro label="Mandala Plant Depot" title={checkout ? 'Захиалгын лавлагаа' : 'Таны сагс'} />
    <section className="wrap section"><CartContents checkout={checkout} clock={clock} /></section></>;
}

export function AccountPage(): ReactElement {
  return <><PageIntro label="Mandala Plant Depot" title="Бүртгэл ба захиалга" /><section className="wrap section account-panel">
    <h2>Миний захиалгууд</h2><p>Mandala-ийн дэлгүүрийн бүртгэлээр нэвтэрч, өмнөх захиалгаа шалгана уу.</p>
    <ActionLink href={`${origin}/accounts/orders`}>Захиалгын түүх, нэвтрэх <IconArrowRight size={17} /></ActionLink>
    <TextLink href={phoneHref(phone)}>Захиалгын талаар лавлах</TextLink>
  </section></>;
}
