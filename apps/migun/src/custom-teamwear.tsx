import { useEffect, useState, type FormEvent, type ReactElement } from 'react';
import { IconArrowRight, IconCopy, IconMail } from '@tabler/icons-react';
import { Button } from 'erxes-ui/components/button';
import { Input } from 'erxes-ui/components/input';
import { categoryName, email, facebook, getProduct, isColor, phone, phoneHref, productPath, sizes, type Product } from './catalog';
import { ActionLink, Heading, PageIntro, Photo, TextLink } from './ui';

const stages = [
  'Хувцасны төрлөө сонгох',
  'Багийн лого, нэр, өнгө, загвараа илгээх',
  'Размер, тоо ширхэгээ баталгаажуулах',
  'Үнийн санал авах',
  'Эцсийн загвараа зөвшөөрөх',
  'Үйлдвэрлэл эхлэх',
  'Бэлэн захиалгаа хүлээн авах',
] as const;

interface Selection {
  product?: Product;
  quantity: string;
  size: string;
  color: string;
}

const initial: Selection = { quantity: '', size: '', color: '' };
const apparelTypes = ['Спортын хувцас', 'Дүрэмт хувцас', 'Ажлын болон хамгаалалтын хувцас', 'Бусад'] as const;

function readSelection(): Selection {
  const params = new URLSearchParams(location.search);
  const product = getProduct(Number(params.get('product')));
  if (!product) return initial;
  const variant = product.variants.find(({ id }) => id === Number(params.get('variant')));
  const size = params.get('size') ?? '';
  const count = Number(params.get('quantity'));
  return {
    product,
    size: sizes(product).includes(size) ? size : '',
    quantity: Number.isSafeInteger(count) && count > 0 ? String(count) : '',
    color: variant?.options.find(({ title }) => isColor(title))?.value ?? '',
  };
}

export function CustomFeature(): ReactElement {
  return <section className="custom-feature"><div className="wrap">
    <div><p className="eyebrow">CUSTOM TEAMWEAR</p><h2>Танай багийн өөрийн өнгө төрх</h2>
      <p>Сургууль, спортын баг, клуб, байгууллага, арга хэмжээний хамт олонд зориулсан захиалгат хувцас.</p>
      <ActionLink href="/custom-teamwear">Захиалгат хувцасны үнийн санал авах <IconArrowRight size={18} /></ActionLink></div>
    <Photo url="/media/team.webp" alt="MIGUN-ийн багийн хувцастай тамирчид" large />
  </div></section>;
}

export function CustomTeamwear(): ReactElement {
  const [selection, setSelection] = useState(initial);
  const [draft, setDraft] = useState('');
  const [status, setStatus] = useState('');
  useEffect(() => { setSelection(readSelection()); }, []);

  function prepare(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const value = (key: string): string => String(fields.get(key) ?? '').trim();
    const quantity = Number(value('quantity'));
    if (value('team').length < 2 || value('contact').length < 2 || !/^\d{8}$/.test(value('phone')) ||
        !value('type') || !Number.isSafeInteger(quantity) || quantity < 1) {
      setStatus('Нэр, 8 оронтой утасны дугаар, хувцасны төрөл болон тоо ширхэгээ шалгана уу.');
      return;
    }
    const { product } = selection;
    const message = [
      'Сайн байна уу? Захиалгат хувцасны үнийн санал авъя.',
      '',
      `Байгууллага / баг: ${value('team')}`,
      `Холбоо барих хүн: ${value('contact')}`,
      `Утас: ${value('phone')}`,
      `Хувцасны төрөл: ${value('type')}`,
      `Тоо ширхэг: ${quantity}`,
      ...(value('size') ? [`Хүссэн размер: ${value('size')}`] : []),
      ...(value('colors') ? [`Хүссэн өнгө: ${value('colors')}`] : []),
      ...(product ? [`Загвар: ${product.name.trim()}${product.sku ? ` (${product.sku})` : ''}`] : []),
      ...(value('notes') ? [`Нэмэлт шаардлага: ${value('notes')}`] : []),
    ].join('\n');
    setDraft(message);
    setStatus('Лавлагаа бэлэн боллоо. Мэйлээ шалгаад илгээнэ үү.');
  }

  return <>
    <PageIntro label="MIGUN CUSTOM TEAMWEAR" title="Танай багийн өөрийн өнгө төрх">
      <p>Багийн загвар, өнгө, хэмжээ, тоо ширхэгээ тодорхойлоод үнийн санал аваарай.</p>
    </PageIntro>
    <section className="wrap section custom-layout">
      <div>
        <Heading label="MIGUN" title="Захиалгын явц" />
        <ol className="custom-stages">{stages.map((stage) => <li key={stage}>{stage}</li>)}</ol>
        <TextLink href={phoneHref(phone)}>{phone}</TextLink>
      </div>
      <div className="custom-form-panel">
        <h2>Захиалгат хувцасны үнийн санал авах</h2>
        {selection.product && <div className="selected-product">
          <Photo url={selection.product.images[0]} alt="" />
          <a href={productPath(selection.product)}>{selection.product.name}</a>
        </div>}
        <form className="inquiry-form" key={selection.product?.id ?? 'custom'} onSubmit={prepare} onChange={() => { setDraft(''); setStatus(''); }}>
          <label>Байгууллага эсвэл багийн нэр<Input className="store-input" name="team" required minLength={2} maxLength={100} /></label>
          <label>Холбоо барих хүн<Input className="store-input" name="contact" autoComplete="name" required minLength={2} maxLength={70} /></label>
          <label>Утасны дугаар<Input className="store-input" name="phone" type="tel" inputMode="numeric" pattern="[0-9]{8}" autoComplete="tel-national" required maxLength={8} /></label>
          <label>Хувцасны төрөл<select name="type" required defaultValue={selection.product ? categoryName(selection.product) : ''}>
            <option value="" disabled>Төрлөө сонгоно уу</option>
            {selection.product && <option value={categoryName(selection.product)}>{categoryName(selection.product)}</option>}
            {apparelTypes.filter((name) => !selection.product || name !== categoryName(selection.product)).map((type) => <option value={type} key={type}>{type}</option>)}
          </select></label>
          <label>Тоо ширхэг<Input className="store-input" name="quantity" type="number" min={1} step={1} required defaultValue={selection.quantity} /></label>
          <label>Хүссэн размер<Input className="store-input" name="size" maxLength={90} defaultValue={selection.size} /></label>
          <label>Хүссэн өнгө<Input className="store-input" name="colors" maxLength={100} defaultValue={selection.color} /></label>
          <label>Нэмэлт шаардлага<textarea className="store-textarea" name="notes" rows={3} maxLength={1000} /></label>
          <small>Лого эсвэл загварын файлаа мэйлд хавсаргаж болно.</small>
          <Button type="submit" className="action solid" variant="ghost">Лавлагаа бэлтгэх <IconArrowRight size={17} /></Button>
        </form>
        {draft && <div className="inquiry-actions">
          <ActionLink href={`mailto:${email}?subject=${encodeURIComponent('MIGUN — Захиалгат хувцасны үнийн санал')}&body=${encodeURIComponent(draft)}`}><IconMail size={17} /> Мэйл нээх</ActionLink>
          <Button type="button" className="action line" variant="ghost" onClick={async () => {
            try { await navigator.clipboard.writeText(draft); setStatus('Лавлагааг хууллаа.'); }
            catch { setStatus('Хуулах боломжгүй байна. Мэйлээр үргэлжлүүлнэ үү.'); }
          }}><IconCopy size={17} /> Лавлагаа хуулах</Button>
        </div>}
        <p role="status">{status}</p>
        <TextLink href={facebook}>Facebook-ээр холбогдох</TextLink>
      </div>
    </section>
  </>;
}