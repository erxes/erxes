import { type ReactElement } from 'react';
import { IconBrandFacebook, IconMail, IconMapPin, IconPhone } from '@tabler/icons-react';
import { email, facebook, phone, phoneHref, shop } from './catalog';
import { PageIntro } from './ui';

const map = 'https://www.google.com/maps/search/?api=1&query=River+Tower+River+Garden+Ulaanbaatar';

export function InfoPage(): ReactElement {
  return <><PageIntro label="Mandala Plant Depot" title="Дэлгүүр ба үйлчилгээ" />
    <section className="wrap section info-grid">
      <article className="info-card" id="contact"><h2>Холбоо барих</h2>
        <a href={map}><IconMapPin size={20} />{shop.address}</a>
        <a href={phoneHref(phone)}><IconPhone size={20} />{phone}</a>
        <a href={`mailto:${email}`}><IconMail size={20} />{email}</a>
        <a href={facebook}><IconBrandFacebook size={20} />Mandala Plant Depot</a>
      </article>
      <article className="info-card" id="delivery"><h2>Хүргэлт</h2>{shop.deliveryPolicy && <p>{shop.deliveryPolicy}</p>}</article>
      <article className="info-card" id="payment"><h2>Төлбөр</h2>{shop.paymentPolicy && <p>{shop.paymentPolicy}</p>}</article>
      <article className="info-card" id="returns"><h2>Үйлчилгээний нөхцөл</h2>{shop.returnPolicy && <p>{shop.returnPolicy}</p>}</article>
    </section>
  </>;
}
