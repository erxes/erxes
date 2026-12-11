import { useState, type ReactElement } from 'react';
import { IconArrowDownRight, IconArrowRight, IconMapPin, IconPhone } from '@tabler/icons-react';
import { Button } from 'erxes-ui/components/button';
import { about, collectionPath, collectionProducts, collections, deliveryOptions, email, featured, lifestyles, listingPrice, locations, money, newest, origin, phone, phoneHref, popular, products, shop, stories } from './catalog';
import { CupCurrent, FilmGallery } from './home-discovery';
import { ProductGrid, RecentProducts } from './shop';
import { ActionLink, Heading, PageIntro, Photo, TextLink } from './ui';

export const guides = [
  { slug: 'table-styling', title: 'The Art of Setting a Table', image: '/media/botanic-mobile.webp',
    text: 'Ширээний гол өнгөө сонгоод таваг, салфетка, цэцгээ тэр өнгөтэй хослуулаарай. Хээтэй таваг дээр нэг өнгийн жижиг аяга тавьж, хээг нь ил харагдуулж болно.\n\nТөв чимэглэлээ намхан байрлуулбал зочид бие биеэ төвөггүй харна. Усны аяга, үйлчлэх тавагтаа зай үлдээгээрэй.', link: '/lifestyle/dining' },
  { slug: 'afternoon-tea', title: 'Afternoon Tea at Home', image: '/media/oven.webp',
    text: 'Цайны гүц, аяга, жижиг таваг, амттан өрөх тавиураа бэлдээрэй. Цайгаа нэг дор тавиад, амттан бүрд жижиг халбага эсвэл хавчаар тавьбал зочид өөрт тохирохоо сонгоход амар.\n\nӨөр өөр хээтэй аягыг ижил өнгийн таваг эсвэл даавуун салфеткаар холбоорой.', link: '/lifestyle/afternoon-tea' },
  { slug: 'dinner-set', title: 'Choosing a Dinner Set', image: '/media/blue.webp',
    text: 'Өдөр тутам хэдэн хүн хооллодог, зочин ирэхэд хэдэн таваг хэрэг болдгийг тооцоолоорой. Иж бүрдлийн нэрээс гадна хэдэн аяга, тавагтай, тус бүрийн хэмжээ ямар байгааг дэлгэрэнгүй мэдээллээс шалгана.\n\nТаваг шүүгээ, аяга таваг угаагчид багтах эсэхийг хэмжиж, дараа нь тусад нь нэмж авах боломжийг дэлгүүрээс лавлаарай.', link: '/products?type=dinnerware' },
  { slug: 'porcelain-care', title: 'Caring for Your Porcelain', image: '/media/quality.webp',
    text: 'Шаазан бүрийн арчилгааны заавар өөр байж болно. Богино долгионы зуух, шарах шүүгээ, аяга таваг угаагчид хийхийн өмнө тухайн эдлэлийн тэмдэглэгээ, үйлдвэрлэгчийн зааврыг шалгаарай.\n\nДавхарлаж хадгалахдаа хооронд нь зөөлөн тусгаарлагч тавьж, ирмэгийг нь үрэлтээс хамгаалаарай. Portmeirion Mongolia-ийн зууханд ашиглах тухай эх нийтлэлийг мөн үзэх боломжтой.', link: '/posts/815' },
  { slug: 'gift-guide', title: 'Gifts for a Beautiful Home', image: '/media/sara.webp',
    text: 'Цайнд дуртай хүнд гүц, аяга, харин зочин дайлах дуртай хүнд үйлчлэх таваг эсвэл поднос сонгож болно. Хүлээн авах хүний гэрт аль хэдийн байгаа өнгө, хээтэй нийцэх эсэхийг бодолцоорой.\n\nТөсвөөр шүүж, савлагаа болон нөөцийг салбараас баталгаажуулаарай.', link: '/gifts' },
  { slug: 'seasonal-table', title: 'A Table for Every Season', image: '/media/green.webp',
    text: 'Улирлын өнгийг даавуун салфетка, шинэхэн цэцэг эсвэл жимсээр оруулаад, өдөр тутмын таваг аягаа дахин ашиглаарай. Хээтэй тавагтай үед нэг өнгийн бүтээлэг хээг тодруулна.\n\nТом ширээнд чимэглэлээ хэдэн жижиг хэсэгт хуваавал хоол, ус, аяга тавих зай үлдэнэ.', link: '/lifestyle/entertaining' },
];

export function CollectionGallery({ full = false }: { full?: boolean }): ReactElement {
  const list = full ? collections : collections.slice(0, 4);
  return <div className={`collection-grid ${full ? 'full' : 'editorial-grid'}`}>{list.map((collection) => {
    const items = collectionProducts(collection);
    const hero = collection.image ?? items[0]?.images[0];
    const secondary = items.find((product) => product.images[0] && product.images[0] !== hero)?.images[0];
    return <a className={`collection-card ${collection.accent}`} key={collection.slug} href={collectionPath(collection.slug)}>
      <div className="collection-pictures"><Photo url={hero} large className="collection-main" />
        {secondary && <Photo url={secondary} className="collection-secondary" />}
        <span className="collection-arrow"><IconArrowDownRight size={23} stroke={1.4} /></span>
      </div>
      <div className="collection-caption"><h3>{collection.title}</h3><span>{items.length} бүтээгдэхүүн</span></div>
      {collection.description && <p>{collection.description}</p>}
    </a>;
  })}</div>;
}

const shelf = {
  featured: { name: 'Онцлох', href: '/products' },
  newest: { name: 'Шинээр нэмэгдсэн', href: '/products?sort=new' },
  popular: { name: 'Эрэлттэй', href: '/products?sort=popular' },
  sale: { name: 'Хямдрал', href: '/saled-products' },
} as const;

export function Showcase({ clock }: { clock: number }): ReactElement {
  const [active, setActive] = useState<keyof typeof shelf>('featured');
  const sale = products.filter((p) => listingPrice(p, clock).original !== null);
  const items = { featured, newest, popular, sale }[active];
  return <section className="signature section" id="signature"><div className="wrap">
    <Heading label="THE PORTMEIRION EDIT" title="Signature Pieces" action={<TextLink href={shelf[active].href}>Бүгдийг үзэх</TextLink>} />
    <div className="shelf-tabs" aria-label="Бүтээгдэхүүний сонголт">
      {(Object.keys(shelf) as (keyof typeof shelf)[]).map((id) => <Button variant="ghost" key={id} className="tab-btn" aria-pressed={id === active} onClick={() => setActive(id)}>{shelf[id].name}</Button>)}
    </div>
    {items.length > 0 ? <ProductGrid items={items.slice(0, 4)} clock={clock} /> : <p className="empty small">Энэ хэсэгт одоогоор бүтээгдэхүүн байхгүй байна.</p>}
  </div></section>;
}

export function LifestyleGallery(): ReactElement {
  return <div className="lifestyle-grid">{lifestyles.map((item) => <a className={`lifestyle-card lifestyle-${item.slug}`} key={item.slug} href={item.slug === 'gifting' ? '/gifts' : `/lifestyle/${item.slug}`}>
    <div><Photo url={item.image} large /></div><h3>{item.title}<IconArrowRight size={20} stroke={1.4} /></h3><p>{item.copy}</p>
  </a>)}</div>;
}

export function Home({ clock }: { clock: number }): ReactElement {
  return <>
    <section className="hero">
      <div className="hero-picture">
        <picture><source media="(max-width: 720px)" srcSet="/media/botanic-mobile.webp" />
          <img src="/media/botanic.webp" alt="Цэцэгтэй Botanic Garden шаазангаар зассан хоолны ширээ" width={1200} height={800} {...{ fetchpriority: 'high' }} />
        </picture>
        <a href="/collections/botanic-garden" className="hero-caption">Botanic Garden <IconArrowDownRight size={17} /></a>
      </div>
      <div className="wrap hero-inner"><div className="hero-copy">
        <p className="eyebrow"><span /> PORTMEIRION MONGOLIA</p>
        <h1>The Art of<br /> Beautiful<br className="hero-break" /> Living</h1>
        <p>Discover timeless porcelain, distinctive collections and beautiful details that make every moment at home special.</p>
        <div className="hero-actions"><ActionLink href="/collections">Explore collections <IconArrowRight size={17} /></ActionLink><TextLink href="/products">Shop now</TextLink></div>
      </div></div>
    </section>
    <div className="collection-rail"><nav className="wrap" aria-label="Онцлох цуглуулгууд">{collections.slice(0, 6).map(({ slug, title }) => <a key={slug} href={collectionPath(slug)}>{title}</a>)}</nav></div>
    <CupCurrent clock={clock} />
    <section className="wrap section" id="collections"><Heading label="DISTINCTIVE DESIGNS" title="Discover the Collections" action={<TextLink href="/collections">Бүх цуглуулга</TextLink>} /><CollectionGallery /></section>
    <Showcase clock={clock} />
    <section className="wrap section"><Heading label="AT HOME" title="Set the Scene" action={<TextLink href="/lifestyle">Бүгдийг үзэх</TextLink>} /><LifestyleGallery /></section>
    <FilmGallery compact />
    <section className="heritage-feature">
      <Photo url="/media/founders.webp" large alt="Portmeirion-ийг үндэслэгчид шаазангаар зассан ширээний ард" />
      <div><p className="eyebrow">THE PORTMEIRION STORY</p><h2>More Than Tableware.<br />A Tradition of Beautiful Living.</h2>
        <p>Сюзан Уильямс-Эллисийн загвар, Британийн шаазан урлал, өдөр тутмын ширээний соёл.</p>
        <ActionLink href="/about" tone="ivory">Бидний түүх <IconArrowRight size={17} /></ActionLink>
      </div>
    </section>
    <section className="wrap section"><Heading label="THE JOURNAL" title="Inspiration for Your Home" action={<TextLink href="/posts">Бүх нийтлэл</TextLink>} /><JournalGrid compact /></section>
    <RecentProducts clock={clock} />
    <StoreExperience />
  </>;
}

export function JournalGrid({ compact = false }: { compact?: boolean }): ReactElement {
  return <div className="journal-grid">{(compact ? guides.slice(0, 3) : guides).map((guide) => <article className="journal-card" key={guide.slug}>
    <a className="journal-image" href={`/journal/${guide.slug}`} tabIndex={-1} aria-hidden="true"><Photo url={guide.image} large /></a>
    <h3><a href={`/journal/${guide.slug}`}>{guide.title}</a></h3><TextLink href={`/journal/${guide.slug}`}>Унших</TextLink>
  </article>)}</div>;
}

export function JournalPage(): ReactElement {
  return <><PageIntro label="PORTMEIRION MONGOLIA" title="The Journal" />
    <section className="wrap section"><JournalGrid /></section>
    <section className="wrap section"><Heading title="Portmeirion Mongolia-ийн нийтлэлүүд" />
      <div className="journal-grid">{stories.map((story) => <article className="journal-card" key={story.id}>
        <a className="journal-image" href={`/posts/${story.id}`} tabIndex={-1} aria-hidden="true"><Photo url={story.image} large /></a>
        <h3><a href={`/posts/${story.id}`}>{story.title}</a></h3><TextLink href={`/posts/${story.id}`}>Унших</TextLink>
      </article>)}</div>
      <div className="video-link"><TextLink href="/videos">Portmeirion Films</TextLink></div>
    </section></>;
}

export function StoryPage({ story }: { story: (typeof stories)[number] }): ReactElement {
  return <><PageIntro label="THE JOURNAL" title={story.title} /><article className="wrap section article">
    <Photo url={story.image} large alt={story.title} /><div><p>{story.body}</p>
      {story.video && <TextLink href={story.video}>Видео үзэх</TextLink>}
      <TextLink href={`${origin}/posts/${story.id}`}>Эх нийтлэл</TextLink></div>
  </article></>;
}

export function GuidePage({ guide }: { guide: (typeof guides)[number] }): ReactElement {
  return <><PageIntro label="THE JOURNAL" title={guide.title} /><article className="wrap section article">
    <Photo url={guide.image} large alt="" /><div><p>{guide.text}</p><TextLink href={guide.link}>Дэлгэрүүлж үзэх</TextLink></div>
  </article></>;
}

export function AboutPage(): ReactElement {
  return <><PageIntro label="BRITISH PORCELAIN HERITAGE" title="A Tradition of Beautiful Living" />
    <section className="wrap section article">
      <Photo url="/media/founders.webp" large alt="Portmeirion-ийг үүсгэн байгуулагчид" /><div>
        <h2>Portmeirion Mongolia</h2><p>{about.body}</p>
        <p>Portmeirion-ийн үндэслэгч, дизайнер Сюзан Уильямс-Эллисийн түүх болон шаазан эдлэлийн урлалыг Монгол дахь салбарын нийтлэлүүдээс уншаарай.</p>
        <TextLink href="/posts/799">Үүсгэн байгуулагчид</TextLink><TextLink href="/posts/800">Чанар эн тэргүүнд</TextLink><TextLink href={`${origin}/about`}>Компанийн эх танилцуулга</TextLink>
      </div>
    </section><StoreExperience />
  </>;
}

export function StoreExperience(): ReactElement {
  return <section className="stores section" id="stores"><div className="wrap">
    <Heading label="VISIT US" title="The Store Experience" action={<TextLink href="/info">Холбоо барих</TextLink>} />
    <div className="store-grid">{locations.map((location) => <article key={location.title}><IconMapPin size={24} stroke={1.4} /><h3>{location.title}</h3><p>{location.address}</p>
      {location.hours && <p>Цагийн хуваарь {location.hours}</p>}
      <a href={phoneHref(location.phone)}><IconPhone size={16} /> {location.phone}</a>
      <TextLink href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location.map)}`}>Газрын зураг</TextLink>
    </article>)}</div>
  </div></section>;
}

export function InfoPage(): ReactElement {
  return <><PageIntro label="PORTMEIRION MONGOLIA" title="Үйлчилгээ ба холбоо" />
    <section className="wrap section info-grid">
      <article id="contact"><h2>Холбоо барих</h2><p><a href={phoneHref(phone)}>{phone}</a><br /><a href={`mailto:${email}`}>{email}</a></p><TextLink href="#stores">Дэлгүүрийн салбарууд</TextLink></article>
      <article id="delivery"><h2>Хүргэлт</h2><p>{shop.deliveryPolicy ?? 'Хүргэлтийн бүс, төлбөр, хугацааг дэлгүүрээс лавлана уу.'}</p>{deliveryOptions.length > 0 && <dl className="specs">{deliveryOptions.map((option) => <div key={option.id}><dt>{option.title}{option.details && <small>{option.details}</small>}</dt><dd>{option.fee === null ? 'Үнэ лавлах' : money(option.fee)}</dd></div>)}</dl>}
        <TextLink href={phoneHref(phone)}>Хүргэлт лавлах</TextLink></article>
      <article id="payment"><h2>Төлбөр, баримт</h2><p>{shop.paymentPolicy ?? 'Онлайн төлбөр идэвхгүй байна. Төлбөрийн боломжийг дэлгүүрээс лавлана уу.'}</p><p>Хувь хүн, байгууллагын eBarimt-ийн мэдээллийг дэлгүүр баталгаажуулна.</p></article>
      <article id="faq"><h2>Түгээмэл асуулт</h2>
        <details><summary>Нөөцөө яаж шалгах вэ?</summary><p>Барааны хуудсан дээр нийтлэгдсэн нөөцийн төлөв харагдана. «Нөөц лавлах» төлөвтэй барааг салбараас асуугаарай.</p></details>
        <details><summary>Өмнөх захиалгаа яаж шалгах вэ?</summary><p><a href="/account">Миний бүртгэл</a> хэсгээр дамжин эх сайтад нэвтэрнэ.</p></details>
      </article>
    </section><StoreExperience />
  </>;
}