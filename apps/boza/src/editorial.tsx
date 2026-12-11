import { useState, type FormEvent, type ReactElement } from 'react';
import { IconArrowDown, IconArrowRight, IconArrowUpRight, IconDroplet, IconMail, IconPlant2 } from '@tabler/icons-react';
import { Button } from 'erxes-ui/components/button';
import { Input } from 'erxes-ui/components/input';
import { berry, featured, money, photography, productPath, shop, weight } from './catalog';
import { Catalog } from './shop';
import { ActionLink, Heading, PageIntro, Photo, TextLink } from './ui';

function Hero(): ReactElement {
  return <section className="boza-hero">
    <div className="hero-copy">
      <p className="hero-brand">БОЗА</p>
      <h1>Байгалийн үр тарианы <em>амтыг мэдэр.</em></h1>
      <p className="hero-description">Өдөр тутмын хэрэглээнд тань зориулсан үр тарианы тэжээллэг ундаа.</p>
      <div className="hero-actions"><ActionLink href="#collection">Бүтээгдэхүүн үзэх <IconArrowRight size={18} stroke={1.6} /></ActionLink>
        <TextLink href="/about">Бидний тухай</TextLink></div>
    </div>
    <figure className="hero-photo">
      <Photo url={featured.images[0]} alt="Үр тариан дээрх сонгодог БОЗА болон шилэн саванд хийсэн ундаа" large eager prioritySizes="(max-width: 720px) 100vw, 63vw" />
      <figcaption><a href={productPath(featured)}><span><strong>Сонгодог БОЗА</strong><small>{weight(featured)}{featured.price !== null && ' · ' + money(featured.price)}</small></span><IconArrowUpRight size={18} stroke={1.5} /></a></figcaption>
    </figure>
    <div className="hero-index"><a href="#ingredients"><IconPlant2 size={19} stroke={1.4} /> Үр тарианы орц</a><a href="#everyday"><IconDroplet size={18} stroke={1.4} /> Өдөр тутмын хэрэглээ</a><a href="#collection"><IconArrowDown size={18} stroke={1.4} /> Бүтээгдэхүүн</a></div>
  </section>;
}

export function Ingredients(): ReactElement {
  const hasVerifiedBase = featured.grains?.includes('Улаан буудай') && featured.grains.includes('хөх тариа');
  return <section className="ingredients" id="ingredients">
    <div className="wrap ingredient-layout">
      <div className="ingredient-copy">
        <p className="eyebrow"><IconPlant2 size={20} stroke={1.45} /> БОЗА-гийн тухай</p>
        <h2>Энгийн орц.<br /><em>Өвөрмөц амт.</em></h2>
        <p>БОЗА бол үр тарианд суурилсан ундаа. Сонгодог амтаас гадна нэрс, аньстай сонголттой.</p>
        {hasVerifiedBase && <dl className="ingredient-list">
          <div><dt>Улаан буудай · Хөх тариа</dt><dd>Ундааны үр тарианы үндэс.</dd></div>
          <div><dt>Цэвэршүүлсэн ус</dt><dd>Бүтээгдэхүүний үндсэн орц.</dd></div>
          <div><dt>Аньс · Нэрс</dt><dd>Жимстэй бүтээгдэхүүний орц.</dd></div>
        </dl>}
        <TextLink href={productPath(featured)}>Бүтээгдэхүүний бүтэн орц</TextLink>
      </div>
      <div className="ingredient-image"><Photo url={photography.about} alt="БОЗА-гийн савлагаа, үр тариа болон аягалсан ундаа" large /></div>
    </div>
  </section>;
}

function Everyday(): ReactElement {
  return <section className="section wrap everyday" id="everyday">
    <Heading label="Өдөр тутмын амт" title="Ширээн дээрх БОЗА." />
    <div className="everyday-layout">
      <figure className="everyday-visual">
        <Photo url={berry?.images[0]} alt="Жимстэй БОЗА-гийн савлагаа ширээн дээр" large />
      </figure>
      <div className="everyday-copy"><h3>Өглөөний ширээнээс өдрийн завсарлага хүртэл.</h3>
        <p>Хөргөсөн БОЗА-г аягандаа хийж, дуртай амтаа өглөөний цайтайгаа эсвэл өдрийн завсарлагаар амтлаарай.</p>
        <ActionLink href="/products" tone="line">Амтаа сонгох <IconArrowRight size={18} stroke={1.5} /></ActionLink>
      </div>
    </div>
  </section>;
}

export function Newsletter(): ReactElement {
  const [address, setAddress] = useState('');
  function prepare(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setAddress(String(fields.get('email') ?? '').trim());
  }
  const link = `mailto:${shop.email}?subject=${encodeURIComponent('БОЗА · Мэдээлэл авах хүсэлт')}&body=${encodeURIComponent(`БОЗА-гийн бүтээгдэхүүний шинэ мэдээллийг ${address} хаягаар авахыг хүсэж байна.`)}`;
  return <section className="newsletter">
    <div className="wrap newsletter-inner">
      <div><h2>БОЗА-гийн шинэ мэдээ</h2><p>Шинэ бүтээгдэхүүний мэдээлэл авах хүсэлтээ имэйлээр илгээгээрэй.</p></div>
      <div>
        <form className="newsletter-form" onSubmit={prepare} onChange={() => setAddress('')}>
          <Input name="email" type="email" required maxLength={150} autoComplete="email" className="store-input" aria-label="Имэйл хаяг" placeholder="Таны имэйл хаяг" />
          <Button type="submit" className="action solid" variant="ghost">Хүсэлт бэлтгэх</Button>
        </form>
        {address && <div className="newsletter-status" role="status"><p>Мэдээлэл авах хүсэлтээ илгээнэ үү.</p><ActionLink href={link} tone="line"><IconMail size={17} /> Имэйл нээх</ActionLink></div>}
      </div>
    </div>
  </section>;
}

export function Home(): ReactElement {
  return <><Hero /><Catalog embedded /><Ingredients /><Everyday /><Newsletter /></>;
}

export function AboutPage(): ReactElement {
  return <><PageIntro label="БОЗА" title="Бидний тухай" /><Ingredients /><Everyday /></>;
}
