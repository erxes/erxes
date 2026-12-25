import { useState, type ReactElement } from 'react';
import { IconArrowLeft, IconArrowRight, IconShoppingBag, IconZoomIn } from '@tabler/icons-react';
import { Button } from 'erxes-ui/components/button';
import { description, flavor, inCategory, money, packCategory, productPath, products, purchasable, singleCategory, source, titleOf, weight, type Product } from './catalog';
import { Quantity, useStore } from './store';
import { ActionLink, Heading, Modal, PageIntro, Photo, TextLink } from './ui';

function ProductCard({ product }: { product: Product }): ReactElement {
  const { dispatch } = useStore();
  const amount = weight(product);
  return <article className={`product-card ${flavor(product)}`}>
    <a className="card-photo" href={productPath(product)} tabIndex={-1} aria-hidden="true"><Photo url={product.images[0]} large prioritySizes="(max-width: 620px) 48vw, 30vw" /></a>
    <div className="card-body">
      {amount && <p className="weight">{amount}</p>}
      <h3><a href={productPath(product)}>{titleOf(product)}</a></h3>
      <p className="card-description">{description(product)}</p>
      <div className="card-bottom"><strong>{product.price === null ? 'Үнэ лавлах' : money(product.price)}</strong>
        {purchasable(product) ?
          <Button className="add-btn" variant="ghost" onClick={() => dispatch({ type: 'add', id: product.id, quantity: 1 })} aria-label={`${product.name} сагслах`}><IconShoppingBag size={21} stroke={1.6} /><span>Сагслах</span></Button> :
          <TextLink href={productPath(product)}>Дэлгэрэнгүй</TextLink>}
      </div>
    </div>
  </article>;
}

const groups = [
  { id: singleCategory, label: 'Дан бүтээгдэхүүн' },
  { id: packCategory, label: 'Багц бүтээгдэхүүн' },
];

export function Catalog({ embedded = false }: { embedded?: boolean }): ReactElement {
  const [category, select] = useState<number | null>(null);
  return <>
    {!embedded && <PageIntro label="БОЗА" title="Бүтээгдэхүүн" />}
    <section className={`section wrap catalog${embedded ? ' home-catalog' : ''}`} id="collection">
      {embedded && <Heading label="Бүтээгдэхүүн" title="Амтаа сонгоорой." action={<TextLink href="/products">Бүтэн каталог</TextLink>} />}
      <div className="category-filter" role="group" aria-label="Бүтээгдэхүүний ангилал">
        <Button className="filter-btn" variant="ghost" aria-pressed={category === null} onClick={() => select(null)}>Бүгд</Button>
        {groups.map(({ id, label }) => <Button key={id} className="filter-btn" variant="ghost" aria-pressed={category === id} onClick={() => select(id)}>{label}</Button>)}
      </div>
      {(category === null ? groups : groups.filter(({ id }) => id === category)).map(({ id, label }) => {
        const items = products.filter((product) => inCategory(product, id));
        if (!items.length) return null;
        return <div key={id} className="catalog-group"><div className="catalog-divider"><h2>{label}</h2><span>{items.length}</span></div>
          <div className={`product-grid${id === packCategory ? ' pack-grid' : ''}`}>{items.map((product) => <ProductCard key={product.id} product={product} />)}</div>
        </div>;
      })}
    </section>
  </>;
}

export function ProductPage({ product }: { product: Product }): ReactElement {
  const [quantity, setQuantity] = useState(1);
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState(false);
  const { dispatch } = useStore();
  const image = product.images[index] ?? product.images[0];
  const amount = weight(product);
  return <>
    <section className="wrap section detail">
      <a className="back-link" href="/products"><IconArrowLeft size={17} /> Бүтээгдэхүүн</a>
      <div className="detail-grid">
        <div>
          <div className={`detail-photo ${flavor(product)}`}>
            <Photo url={image} alt={product.name} large eager />
            <Button className="icon-btn zoom-btn" variant="ghost" onClick={() => setZoom(true)} aria-label="Зураг томруулах"><IconZoomIn size={23} stroke={1.5} /></Button>
          </div>
          {product.images.length > 1 && <div className="thumbnails">{product.images.map((item, position) => <Button
            key={item} variant="ghost" className="thumb" aria-label={`Зураг ${position + 1}`} aria-pressed={position === index} onClick={() => setIndex(position)}><Photo url={item} /></Button>)}</div>}
        </div>
        <div className="detail-copy">
          <p className="eyebrow">{amount ?? 'Савлагааг лавлана уу'}</p>
          <h1>{product.name}</h1>
          <p>{description(product)}</p>
          <strong className="detail-price">{product.price === null ? 'Үнэ лавлах' : money(product.price)}</strong>
          <p className="stock-status">{purchasable(product) ? product.stock === null ? 'Нөөц лавлах' : 'Бэлэн' : 'Дэлгүүрээс лавлах'}</p>
          {purchasable(product) ? <div className="purchase-row">
            <Quantity value={quantity} maximum={product.stock ?? 999} change={setQuantity} />
            <Button className="action solid" variant="ghost" onClick={() => dispatch({ type: 'add', id: product.id, quantity })}><IconShoppingBag size={19} /> Сагсанд нэмэх</Button>
          </div> : <ActionLink href="/contact">Дэлгүүрээс лавлах <IconArrowRight size={17} /></ActionLink>}
          <dl className="specs">
            {product.grains && <div><dt>Үндсэн орц</dt><dd>{product.grains}</dd></div>}
            {product.added && <div><dt>Нэмэлт орц</dt><dd>{product.added}</dd></div>}
            {product.storage && <div><dt>Хадгалалт</dt><dd>{product.storage}</dd></div>}
            {product.sku && <div><dt>Барааны код</dt><dd>{product.sku}</dd></div>}
          </dl>
          <TextLink href={source + productPath(product)}>Эх каталог</TextLink>
        </div>
      </div>
    </section>
    {zoom && <Modal title={product.name} close={() => setZoom(false)}><div className="zoom-image"><Photo url={image} alt={product.name} large eager /></div></Modal>}
    {product.reviews.length > 0 && <section className="section wrap"><Heading title="Хэрэглэгчдийн сэтгэгдэл" />
      {product.reviews.map(({ body, rating }, position) => <blockquote key={position}><strong>{rating}/5</strong><p>{body}</p></blockquote>)}
    </section>}
    <section className="wrap section related"><Heading title="Бусад бүтээгдэхүүн" />
      <div className="product-grid">{products.filter((item) => item.id !== product.id && item.category === product.category).map((item) => <ProductCard key={item.id} product={item} />)}</div>
    </section>
  </>;
}
