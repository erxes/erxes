import { type ReactElement } from 'react';
import { IconArrowDownRight, IconArrowRight, IconMail, IconPhone } from '@tabler/icons-react';
import { about, brandPath, brands, bundleProducts, categories, email, facebook, getProduct, money, origin, phone, phoneHref, productBrand, products, shop, stories } from './catalog';
import { BrandHero } from './brand-hero';
import { CatalogPage, ProductGrid, RecentProducts } from './shop';
import { ActionLink, Heading, PageIntro, Photo, TextLink } from './ui';

export function BrandGallery(): ReactElement {
  return <div className="brand-grid">{brands.map((brand) => {
    const item = products.find((p) => productBrand(p)?.id === brand.id);
    return <a className={`brand-card tone-${brand.tone}`} href={brandPath(brand.slug)} key={brand.id}>
      <div className="brand-card-photo"><Photo url={brand.image ?? item?.images[0] ?? brand.logo} large /></div>
      <div className="brand-card-copy">
        {brand.logo && <Photo className="brand-icon" url={brand.logo} />}
        <h3>{brand.title}</h3>
        {brand.description && <p>{brand.description}</p>}
        <span>Бүтээгдэхүүн үзэх <IconArrowDownRight size={17} /></span>
      </div>
    </a>;
  })}</div>;
}

export function Categories(): ReactElement {
  return <div className="category-links">{categories.map((category) => <a href={`/products?category=${category.id}`} key={category.id} className={category.parent === null ? 'parent' : 'child'}>
    {category.name} <IconArrowDownRight size={16} />
  </a>)}<a className="parent" href="/bundles">Багц бүтээгдэхүүн <IconArrowDownRight size={16} /></a></div>;
}

export function Home({ clock }: { clock: number }): ReactElement {
  const offer = getProduct(782256);
  return <>
    <BrandHero />
    <section className="wrap section" id="brands">
      <Heading label="THREE BRANDS. ONE HOME." title="Брэндүүдээ танин мэдээрэй" action={<TextLink href="/brands">Бүх брэнд</TextLink>} />
      <BrandGallery />
    </section>
    <CatalogPage clock={clock} embedded />
    <section className="wrap section"><Heading label="MONCREAM" title="Ангиллаар үзэх" /><Categories /></section>
    {offer && <section className="bundle-feature"><Photo url={offer.images[0]} large alt={offer.name} /><div>
      <p className="eyebrow">MONCREAM SETS</p><h2>Хамтдаа хэрэглэх арчилгаа</h2><p>{offer.name}</p>
      <ActionLink href="/bundles">Бүх багц бүтээгдэхүүн <IconArrowRight size={18} /></ActionLink>
    </div></section>}
    <section className="wrap section">
      <Heading label="MONCREAM" title="Багц бүтээгдэхүүн" />
      <ProductGrid items={bundleProducts.slice(0, 4)} clock={clock} />
    </section>
    <CompanyStory />
    <section className="wrap section"><Heading label="MONCREAM JOURNAL" title="Мэдээ, зөвлөгөө" action={<TextLink href="/posts">Бүх нийтлэл</TextLink>} /><JournalGrid compact /></section>
    <RecentProducts clock={clock} />
  </>;
}

function CompanyStory(): ReactElement {
  return <section className="company-story section"><div className="wrap">
    <Photo url="/media/about.webp" large alt="Монкрем компанийн танилцуулга" />
    <div><p className="eyebrow">MONCREAM</p><h2>Эрүүл хэрэглээг ирээдүйдээ</h2>
      <p>Монкрем нь Халгай, Маалай &amp; Моолой, Доктор Уна брэндүүдээ нэг дор танилцуулж байна.</p>
      <ActionLink href="/about" tone="ivory">Бидний тухай <IconArrowRight size={17} /></ActionLink>
    </div>
  </div></section>;
}

function JournalGrid({ compact = false }: { compact?: boolean }): ReactElement {
  return <div className="journal-grid">{(compact ? stories.slice(0, 3) : stories).map((article) => <article className="journal-card" key={article.id}>
    <a className="journal-image" href={`/posts/${article.id}`} tabIndex={-1} aria-hidden="true"><Photo url={article.image} large /></a>
    <h3><a href={`/posts/${article.id}`}>{article.title}</a></h3><TextLink href={`/posts/${article.id}`}>Унших</TextLink>
  </article>)}</div>;
}

export function JournalPage(): ReactElement {
  return <><PageIntro label="MONCREAM" title="Мэдээ, зөвлөгөө" /><section className="wrap section"><JournalGrid /></section></>;
}

export function StoryPage({ story }: { story: (typeof stories)[number] }): ReactElement {
  return <><PageIntro label="MONCREAM JOURNAL" title={story.title} /><article className="wrap section article">
    <Photo url={story.image} large alt={story.title} /><div><p>{story.body}</p>
      {story.video && <TextLink href={story.video}>Бичлэг үзэх</TextLink>}
      <TextLink href={`${origin}/posts/${story.id}`}>Эх нийтлэл</TextLink></div>
  </article></>;
}

export function AboutPage(): ReactElement {
  return <><PageIntro label="MONCREAM" title="Эрүүл хэрэглээг ирээдүйдээ" /><section className="wrap section article">
    <Photo url="/media/about.webp" alt="Монкрем" large /><div><p>{about.body}</p>
      <TextLink href={`${origin}/about`}>Компанийн эх танилцуулга</TextLink></div>
  </section></>;
}

export function InfoPage(): ReactElement {
  return <><PageIntro label="MONCREAM" title="Үйлчилгээ ба холбоо" /><section className="wrap section info-grid">
    <article id="contact"><h2>Холбоо барих</h2><p>{shop.address}</p><p><a href={phoneHref(phone)}><IconPhone size={16} /> {phone}</a></p><p><a href={`mailto:${email}`}><IconMail size={16} /> {email}</a></p><TextLink href={facebook}>Facebook</TextLink></article>
    <article id="delivery"><h2>Хүргэлт</h2><p>{shop.deliveryPolicy}</p>
      <dl className="specs">{shop.delivery.map((option) => <div key={option.id}><dt>{option.title}</dt><dd>{option.fee === null ? 'Үнэ лавлах' : money(option.fee)}</dd></div>)}</dl><TextLink href={`${origin}/checkout`}>Эх дэлгүүр</TextLink></article>
    <article id="payment"><h2>Төлбөр, баримт</h2><p>{shop.paymentPolicy}</p><p>Онлайн төлбөр идэвхгүй байна.</p></article>
    <article id="returns"><h2>Буцаалтын нөхцөл</h2><p>{shop.returnPolicy}</p><TextLink href={phoneHref(phone)}>Үйлчилгээний талаар лавлах</TextLink></article>
    <article id="faq"><h2>Түгээмэл асуулт</h2><details><summary>Нөөцөө хаанаас шалгах вэ?</summary><p>Дэлгэрэнгүй мэдээллээс бараагаа шалгаж, үлдэгдлийг Монкремээс лавлана уу.</p></details>
      <details><summary>Өмнөх захиалгаа яаж шалгах вэ?</summary><p><a href="/account">Миний бүртгэл</a> хэсгээр эх дэлгүүрт нэвтэрнэ.</p></details></article>
  </section></>;
}