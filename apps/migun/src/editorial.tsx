import type { ReactElement } from 'react';
import { IconArrowDownRight, IconArrowRight, IconBrandFacebook, IconMail, IconPhone } from '@tabler/icons-react';
import { about, email, facebook, getProduct, origin, phone, phoneHref, populatedCategories, shop, sport, stories, uniform } from './catalog';
import { CustomFeature } from './custom-teamwear';
import { CatalogPage, ProductGrid, RecentProducts } from './shop';
import { ActionLink, Heading, PageIntro, Photo, TextLink } from './ui';

const collections = [
  { id: sport, title: 'Спорт хувцас', copy: 'Тамирын хослол, бэлтгэлийн хувцас, тоглолтын өмсгөл.', product: 814339, tone: 'sport' },
  { id: uniform, title: 'Дүрэмт хувцас', copy: 'Сургууль, клуб, хамт олны дүрэмт хувцас.', product: 955100, tone: 'uniform' },
] as const;

export function Categories(): ReactElement {
  return <>
    <div className="category-feature-grid">{collections.map((category) => <a className={`sport-category ${category.tone}`} key={category.id} href={`/products?category=${category.id}`}>
      <div><p className="eyebrow">MIGUN COLLECTION</p><h3>{category.title}</h3><span>{category.copy}</span>
        <span className="category-cta">Үзэх <IconArrowDownRight size={17} /></span></div>
      <Photo url={getProduct(category.product)?.images[0]} large />
    </a>)}</div>
    <div className="category-links">{populatedCategories.filter(({ parent }) => parent !== null).map((category) => <a href={`/products?category=${category.id}`} key={category.id}>{category.name.trim()} <IconArrowDownRight size={15} /></a>)}
      <a href="/custom-teamwear">Ажлын хувцасны захиалга <IconArrowDownRight size={15} /></a></div>
  </>;
}

export function Home({ clock }: { clock: number }): ReactElement {
  const featured = [955116, 814339, 955100, 656766].flatMap((id) => {
    const product = getProduct(id);
    return product ? [product] : [];
  });
  return <>
    <section className="campaign-hero">
      <div className="campaign-photo"><picture><source media="(max-width: 720px)" srcSet="/media/hero-mobile.webp" />
        <img src="/media/hero.webp" alt="MIGUN-ийн өнгөлөг багийн спорт хослол өмссөн тамирчид" {...{ fetchpriority: 'high' }} />
      </picture></div>
      <div className="wrap campaign-inner"><div className="campaign-copy">
        <p className="eyebrow"><span /> MIGUN — MOVE AS ONE.</p>
        <h1>ӨӨРИЙН БАГ.<br />ӨӨРИЙН ӨНГӨ.<br /><span>ӨӨРИЙН МИГҮН.</span></h1>
        <p>Хөдөлгөөн бүрт тав тух. Баг бүрт өөрийн өнгө төрх.</p>
        <div className="campaign-actions"><ActionLink href="/products">Бүтээгдэхүүн үзэх <IconArrowRight size={18} /></ActionLink><ActionLink href="/custom-teamwear" tone="line">Захиалгат хувцас</ActionLink></div>
      </div></div>
    </section>
    <section className="wrap section" id="categories"><Heading label="MIGUN COLLECTION" title="Ангиллаар үзэх" /><Categories /></section>
    <section className="featured section"><div className="wrap">
      <Heading label="BUILT FOR MOVEMENT" title="Онцлох загварууд" action={<TextLink href="/products?sort=popular">Эрэлттэй загварууд</TextLink>} />
      <ProductGrid items={featured} clock={clock} />
    </div></section>
    <CustomFeature />
    <CatalogPage clock={clock} embedded />
    <CompanyStory />
    <section className="wrap section"><Heading label="MIGUN JOURNAL" title="Мэдээ, нийтлэл" action={<TextLink href="/posts">Бүх нийтлэл</TextLink>} /><JournalGrid /></section>
    <RecentProducts clock={clock} />
  </>;
}

function CompanyStory(): ReactElement {
  return <section className="company-story section"><div className="wrap">
    <Photo url="/media/about.webp" large alt="MIGUN үндэсний үйлдвэрлэгчийн танилцуулга" />
    <div><p className="eyebrow">WHY MIGUN?</p><h2>Үндэсний үйлдвэрлэгч. Баг бүрийн итгэлтэй сонголт.</h2>
      <p>2018 оноос багийн спорт, сургуулийн жигдрэлийн хувцас үйлдвэрлэж буй Монголын MIGUN брэнд.</p>
      <ActionLink href="/about" tone="ivory">Бидний тухай <IconArrowRight size={17} /></ActionLink>
    </div>
  </div></section>;
}

function JournalGrid(): ReactElement {
  return <div className="journal-grid">{stories.map((article) => <article className="journal-card" key={article.id}>
    <a className="journal-image" href={`/posts/${article.id}`} tabIndex={-1} aria-hidden="true"><Photo url={article.image} large /></a>
    <h3><a href={`/posts/${article.id}`}>{article.title}</a></h3><TextLink href={`/posts/${article.id}`}>Унших</TextLink>
  </article>)}</div>;
}

export function JournalPage(): ReactElement {
  return <><PageIntro label="MIGUN" title="Мэдээ, нийтлэл" /><section className="wrap section"><JournalGrid /></section></>;
}

export function StoryPage({ story }: { story: (typeof stories)[number] }): ReactElement {
  return <><PageIntro label="MIGUN JOURNAL" title={story.title} /><article className="wrap section article">
    <Photo url={story.image} large alt={story.title} /><div><p>{story.body}</p>
      {story.video && <TextLink href={story.video}>Бичлэг үзэх</TextLink>}
      <TextLink href={`${origin}/posts/${story.id}`}>Эх нийтлэл</TextLink></div>
  </article></>;
}

export function AboutPage(): ReactElement {
  return <><PageIntro label="MIGUN — MOVE AS ONE." title="Үндэсний үйлдвэрлэгч" /><section className="wrap section article">
    <Photo url="/media/about.webp" alt="MIGUN" large /><div><p>{about.body}</p>
      <TextLink href={`${origin}/about`}>Компанийн эх танилцуулга</TextLink></div>
  </section></>;
}

export function InfoPage(): ReactElement {
  return <><PageIntro label="MIGUN" title="Үйлчилгээ ба холбоо" /><section className="wrap section info-grid">
    <article id="contact"><h2>Холбоо барих</h2><p>{shop.address}</p><p><a href={phoneHref(phone)}><IconPhone size={16} /> {phone}</a></p><p><a href={`mailto:${email}`}><IconMail size={16} /> {email}</a></p><p>Вэбийн нөхцөлд дурдсан захиалгын дугаар <a href={phoneHref('99038331')}>99038331</a></p><TextLink href={facebook}><IconBrandFacebook size={16} /> Facebook</TextLink></article>
    <article id="delivery"><h2>Хүргэлт</h2><p>Улаанбаатарт 24–72 цагийн дотор хүргэнэ. Орон нутагт карго эсвэл шуудангаар хүргүүлэх боломжтой. Төлбөр нь захиалгын дүн, хүргэлтийн нөхцөлөөс хамаарна.</p><TextLink href={phoneHref(phone)}>Хүргэлтийн дүн лавлах</TextLink></article>
    <article id="payment"><h2>Төлбөр, баримт</h2><p>Онлайн төлбөр идэвхгүй байна. MIGUN төлбөр болон захиалгын нөхцөлийг баталгаажуулна.</p></article>
    <article id="returns"><h2>Буцаалт, солилцоо</h2><p>Гэмтэлтэй, буруу загвар эсвэл размер ирвэл 48 цагийн дотор MIGUN-тэй холбогдоно уу. Ашигласан эсвэл гэмтээсэн барааг буцаахгүй.</p><TextLink href={origin}>MIGUN эх сайт</TextLink></article>{shop.returnPolicy && <article id="terms"><h2>Үйлчилгээний нөхцөл</h2><details><summary>Эх дэлгүүрийн нөхцөл</summary><p>{shop.returnPolicy}</p></details></article>}
  </section></>;
}