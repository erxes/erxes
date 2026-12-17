import { type ReactElement } from 'react';
import { IconBrandFacebook, IconMail, IconMapPin, IconPhone } from '@tabler/icons-react';
import { money, phoneHref, shop } from './catalog';
import { deliveryOptions } from './delivery';
import { PageIntro } from './ui';

const map = 'https://www.google.com/maps/search/?api=1&query=%D0%91%D0%9E%D0%97%D0%90+%D0%A1%D0%B0%D0%BD%D1%81%D0%B0%D1%80%D1%8B%D0%BD+%D1%82%D1%83%D0%BD%D0%B5%D0%BB%D1%8C';

export function InfoPage(): ReactElement {
  return <><PageIntro label="БОЗА" title="Дэлгүүр ба үйлчилгээ" />
    <section className="wrap section info-grid">
      <article className="info-card" id="contact"><h2>Холбоо барих</h2>
        <a href={map}><IconMapPin size={20} />{shop.address}</a>
        <a href={phoneHref}><IconPhone size={20} />{shop.phone}</a>
        <a href={`mailto:${shop.email}`}><IconMail size={20} />{shop.email}</a>
        <a href={shop.facebook}><IconBrandFacebook size={20} />Boza Mongolia</a>
      </article>
      <article className="info-card" id="delivery"><h2>Хүргэлт ба төлбөр</h2><p>{shop.deliveryTerms}</p>{deliveryOptions.map(({ id, title, fee, publishedLimit }) => <p key={id}>{title}{fee !== null && ' · ' + money(fee)}{publishedLimit !== null && ' · ' + money(publishedLimit) + '-өөс хүргэлтийн тооцоо 0 ₮'}</p>)}<p>{shop.schedule}</p><p>{shop.paymentTerms}</p></article>
      <article className="info-card faq" id="faq"><h2>Түгээмэл асуулт</h2>
        <details><summary>БОЗА-г хэрхэн хадгалах вэ?</summary><p>Хөргүүрт 0–4 °C-д хадгална. Савлагаан дээрх хадгалалтын зааврыг дагана уу.</p></details>
        <details><summary>Хэрхэн хэрэглэх вэ?</summary><p>Уухын өмнө сэгсэрч, задалсны дараа шууд ууж хэрэглэнэ.</p></details>
        <details><summary>Бүтээгдэхүүн ямар савлагаатай вэ?</summary><p>Каталогт 180 гр дан бүтээгдэхүүн болон тус бүр 180 гр савлагаатай 6 ширхэгийн багц байгаа.</p></details>
      </article>
    </section>
  </>;
}
