import { useState, type ReactElement } from 'react';
import { IconArrowDownRight, IconArrowRight, IconBrandFacebook, IconLeaf, IconMail, IconPhone } from '@tabler/icons-react';
import { Button } from 'erxes-ui/components/button';
import { collectionPath, collections, email, facebook, getProduct, listingPrice, money, newest, origin, phone, phoneHref, popular, productPath, products, shop, signature } from './catalog';
import { ProductGrid, RecentProducts } from './shop';
import { ActionLink, Heading, PageIntro, Photo, TextLink } from './ui';

const notes = [
  { slug: 'daily-care', title: 'Өдөр тутмын арчилгааны сонголт', label: 'FEMININE CARE', image: '/media/campaign3.webp',
    body: 'Бүтээгдэхүүн сонгохдоо савлагааны зориулалт, найрлага, хэрэглэх хэсгийг шалгаарай. Үнэртэй болон үнэргүй сонголт байгаа эсэхийг бүтээгдэхүүний нэр, дэлгэрэнгүй мэдээллээс харна уу.', link: '/collections/feminine-care' },
  { slug: 'cotton', title: 'Luena-ийн хэмжээ ба материал', label: 'LUENA', image: '/media/luena.webp',
    body: 'Luena-ийн ердийн болон том хэмжээний савлагааг харьцуулаарай. Материалын тодорхойлолт, ширхгийн тоог бүтээгдэхүүний савлагаа болон каталогийн тайлбараас шалгана.', link: '/collections/luena' },
  { slug: 'mist', title: 'Мистийн найрлагыг хэрхэн унших вэ?', label: 'PDRN COLLECTION', image: '/media/pdrn.webp',
    body: 'Найрлага болон хэрэглэх зааврыг тухайн бүтээгдэхүүний савлагаанаас уншаарай. Saengak-ийн PDRN mist-ийн тайлбар, савлагааны зургийг бүтээгдэхүүний дэлгэрэнгүй хэсэгт оруулсан.', link: '/collections/pdrn' },
] as const;
export const articles = notes;

export function CollectionsGallery(): ReactElement {
  return <div className="collection-grid">{collections.map((collection) => {
    const item = getProduct(collection.ids[0]);
    return <a className={`collection-card tone-${collection.tone}`} key={collection.slug} href={collectionPath(collection.slug)}>
      <div className="collection-pictures"><Photo url={collection.image ?? item?.images[0]} large />
        <span className="collection-arrow"><IconArrowDownRight size={22} stroke={1.4} /></span></div>
      <div className="collection-caption"><h3>{collection.title}</h3></div>
    </a>;
  })}</div>;
}

const shelf = {
  signature: { label: 'Онцлох', href: '/products' },
  newest: { label: 'Шинээр нэмэгдсэн', href: '/products?sort=new' },
  popular: { label: 'Эрэлттэй', href: '/products?sort=popular' },
  sale: { label: 'Хямдрал', href: '/saled-products' },
} as const;

export function Showcase({ clock }: { clock: number }): ReactElement {
  const [active, setActive] = useState<keyof typeof shelf>('signature');
  const sale = products.filter((p) => listingPrice(p, clock).original !== null);
  const items = { signature, newest, popular, sale }[active];
  return <section className="signature section" id="featured"><div className="wrap">
    <Heading label="THE SAENGAK EDIT" title="Everyday Essentials" action={<TextLink href={shelf[active].href}>Бүх бүтээгдэхүүн</TextLink>} />
    <div className="shelf-tabs" aria-label="Бүтээгдэхүүний сонголт">
      {(Object.keys(shelf) as (keyof typeof shelf)[]).map((id) => <Button variant="ghost" key={id} className="tab-btn" aria-pressed={id === active} onClick={() => setActive(id)}>{shelf[id].label}</Button>)}
    </div>
    {items.length > 0 ? <ProductGrid items={items.slice(0, 4)} clock={clock} /> : <p className="empty small">Энэ хэсэгт одоогоор бүтээгдэхүүн байхгүй байна.</p>}
  </div></section>;
}

export function Home({ clock }: { clock: number }): ReactElement {
  const heroProduct = getProduct(577532);
  return <>
    <section className="hero"><div className="wrap hero-inner">
      <div className="hero-copy">
        <p className="eyebrow"><span /> A BEAUTIFUL RITUAL</p>
        <h1>FEEL GOOD<br /> IN YOUR<br /> OWN SKIN.</h1>
        <p>Thoughtful care for every day. Discover products designed to make your everyday routine feel more comfortable, confident, and beautiful.</p>
        <div className="hero-actions"><ActionLink href="/products" tone="ivory">Explore products <IconArrowRight size={17} /></ActionLink><TextLink href="/about">Discover Saengak</TextLink></div>
      </div>
      <div className="hero-picture">
        <picture><source media="(max-width: 700px)" srcSet="/media/hero-mobile.webp" />
          <img src="/media/hero.webp" alt="Saengak-ийн ногоон савлагаатай хөөсөн угаагч" width={721} height={984} {...{ fetchpriority: 'high' }} />
        </picture>
        {heroProduct && <a className="hero-caption" href={productPath(heroProduct)}>{heroProduct.name}<IconArrowRight size={16} /></a>}
      </div>
    </div></section>
    <Showcase clock={clock} />
    <section className="wrap section" id="collections"><Heading title="Shop the Ritual" label="THE COLLECTIONS" action={<TextLink href="/collections">Бүх цуглуулга</TextLink>} /><CollectionsGallery /></section>
    <section className="story-grid">
      <article className="campaign campaign-plum"><Photo url="/media/pdrn.webp" large alt="PDRN Perfume Mist" />
        <div><p className="eyebrow">PDRN COLLECTION</p><h2>A Rose-Tinted Ritual</h2><p>PDRN Perfume Mist</p>
          <ActionLink href="/collections/pdrn" tone="ivory">Цуглуулга үзэх <IconArrowRight size={17} /></ActionLink></div>
      </article>
      <article className="campaign campaign-sage"><Photo url="/media/luena.webp" large alt="Luena Organic Cotton савлагаа" />
        <div><p className="eyebrow">LUENA ORGANIC COTTON</p><h2>Comfort, Every Day</h2><p>Өөрт тохирох Luena савлагаагаа сонгоорой.</p>
          <ActionLink href="/collections/luena">Luena үзэх <IconArrowRight size={17} /></ActionLink></div>
      </article>
    </section>
    <WhySaengak home />
    <section className="wrap section"><Heading label="THE CARE JOURNAL" title="Care, Considered" action={<TextLink href="/posts">Бүх зөвлөгөө</TextLink>} /><JournalGrid /></section>
    <RecentProducts clock={clock} />
    <SocialGallery />
  </>;
}

export function WhySaengak({ home = false }: { home?: boolean }): ReactElement {
  return <section className="wrap section why">
    <div className="why-brand"><img src="/media/logo.webp" alt="Saengak" width={240} height={240} loading="lazy" /></div>
    <div><p className="eyebrow"><IconLeaf size={17} /> WHY SAENGAK</p><h2>Care for Every Day</h2><blockquote>{shop.description}</blockquote>
      <TextLink href={home ? "/about" : "/products"}>{home ? "Бидний тухай" : "Бүтээгдэхүүн үзэх"}</TextLink></div>
  </section>;
}

function JournalGrid(): ReactElement {
  return <div className="journal-grid">{notes.map((item) => <article className="journal-card" key={item.slug}>
    <a className="journal-image" href={`/journal/${item.slug}`} tabIndex={-1} aria-hidden="true"><Photo url={item.image} large /></a>
    <p className="eyebrow">{item.label}</p><h3><a href={`/journal/${item.slug}`}>{item.title}</a></h3><TextLink href={`/journal/${item.slug}`}>Унших</TextLink>
  </article>)}</div>;
}

export function JournalPage(): ReactElement {
  return <><PageIntro label="SAENGAK" title="The Care Journal" /><section className="wrap section"><JournalGrid /></section><SocialGallery /></>;
}

export function GuidePage({ slug }: { slug: string }): ReactElement {
  const article = notes.find((item) => item.slug === slug);
  if (!article) return <PageIntro title="Нийтлэл олдсонгүй" />;
  return <><PageIntro label={article.label} title={article.title} /><article className="wrap section article">
    <Photo url={article.image} large /><div><p>{article.body}</p><TextLink href={article.link}>Бүтээгдэхүүн үзэх</TextLink></div>
  </article></>;
}

export function SocialGallery(): ReactElement {
  return <section className="social-gallery section"><div className="wrap">
    <Heading label="SAENGAK MONGOLIA" title="Follow Saengak" action={<TextLink href={facebook}>Facebook</TextLink>} />
    <div className="social-grid">{[1, 2, 3, 4].map((image) => <a href={facebook} aria-label={`Saengak Mongolia Facebook · ${image}`} key={image}><Photo url={`/media/campaign${image}.webp`} /><IconBrandFacebook size={19} /></a>)}</div>
  </div></section>;
}

export function AboutPage(): ReactElement {
  return <><PageIntro label="A BEAUTIFUL RITUAL" title="Discover Saengak" /><WhySaengak /><SocialGallery /></>;
}

export function InfoPage(): ReactElement {
  return <><PageIntro label="SAENGAK" title="Үйлчилгээ ба холбоо" /><section className="wrap section info-grid">
    <article id="contact"><h2>Холбоо барих</h2><p><a href={phoneHref(phone)}><IconPhone size={16} /> {phone}</a></p><p><a href={`mailto:${email}`}><IconMail size={16} /> {email}</a></p><TextLink href={facebook}>Facebook</TextLink></article>
    <article id="delivery"><h2>Хүргэлт</h2>
      <dl className="specs">{shop.delivery.map((option) => <div key={option.id}><dt>{option.title}</dt><dd>{option.fee === null ? 'Үнэ лавлах' : money(option.fee)}</dd></div>)}</dl>
      <p>Хаягийн хамрах хүрээ, хүргэлтийн хугацааг Saengak-аас лавлана уу.</p><TextLink href={`${origin}/checkout`}>Эх дэлгүүр</TextLink></article>
    <article id="payment"><h2>Төлбөр, баримт</h2><p>Онлайн төлбөр идэвхгүй байна. Төлбөр, баримтын мэдээллийг дэлгүүрээс лавлана уу.</p></article>
    <article id="faq"><h2>Түгээмэл асуулт</h2><details><summary>Нөөцөө хаанаас шалгах вэ?</summary><p>Бүтээгдэхүүний хуудсан дээр нөөцийн төлөв харагдана.</p></details>
      <details><summary>Өмнөх захиалгаа яаж шалгах вэ?</summary><p><a href="/account">Миний бүртгэл</a> хэсгээр эх дэлгүүрт нэвтэрнэ.</p></details></article>
  </section></>;
}