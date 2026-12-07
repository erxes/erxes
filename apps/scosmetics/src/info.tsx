import { type ReactElement } from 'react';
import { IconBrandInstagram, IconMail, IconPhone } from '@tabler/icons-react';
import { phoneHref, shop } from './catalog';
import { PageIntro } from './ui';

export function InfoPage(): ReactElement {
  const locations = shop.address.split('\n').map((line) => line.trim()).filter((line) => /^\d+\./.test(line));
  return <><PageIntro label="S cosmetics" title="Дэлгүүр ба үйлчилгээ" />
    <section className="wrap section info-grid">
      <article className="info-card" id="contact"><h2>Холбоо барих</h2>
        <a href={phoneHref}><IconPhone size={20} />{shop.phone}</a>
        <a href={`mailto:${shop.email}`}><IconMail size={20} />{shop.email}</a>
        <a href={shop.instagram}><IconBrandInstagram size={20} />@scosmetics2014</a>
      </article>
      <article className="info-card"><h2>Салбар дэлгүүрүүд</h2>
        <ol>{locations.map((item) => <li key={item}>{item.replace(/^\d+\.\s*/, '')}</li>)}</ol>
      </article>
      <article className="info-card" id="delivery"><h2>Хүргэлт ба төлбөр</h2><p>{shop.deliveryTerms}</p><p>{shop.paymentTerms}</p></article>
      <article className="info-card" id="terms"><h2>Үйлчилгээний нөхцөл</h2><p>{shop.terms}</p></article>
    </section>
  </>;
}
