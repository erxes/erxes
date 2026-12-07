import { useState, type FormEvent, type ReactElement } from 'react';
import { IconCopy, IconMail } from '@tabler/icons-react';
import { Button } from 'erxes-ui/components/button';
import { Input } from 'erxes-ui/components/input';
import { email, money, phone, phoneHref, shop } from './catalog';
import { ActionLink } from './ui';

interface InquiryItem {
  name: string;
  quantity: number;
  price: number | null;
}

export function CheckoutInquiry({ items, total }: { items: InquiryItem[]; total: number }): ReactElement {
  const [zoneId, setZoneId] = useState('');
  const [draft, setDraft] = useState('');
  const delivery = shop.delivery.find((option) => String(option.id) === zoneId);
  const [status, setStatus] = useState('');
  const mailto = draft ? `mailto:${email}?subject=${encodeURIComponent('MonCream — Захиалгын лавлагаа')}&body=${encodeURIComponent(draft)}` : '';

  function prepare(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const customer = String(fields.get('customer') ?? '').trim();
    const contact = String(fields.get('phone') ?? '').trim();
    if (customer.length < 2 || !/^\d{8}$/.test(contact)) {
      setStatus('Нэр болон 8 оронтой утасны дугаараа шалгана уу.');
      return;
    }
    const address = String(fields.get('address') ?? '').trim();
    if (delivery && address.length < 5) {
      setStatus('Хүргэлтийн хаягаа тодорхой бичнэ үү.');
      return;
    }
    const receipt = fields.get('receipt');
    const receiptLabel = receipt === 'organization' ? 'Байгууллагын eBarimt' : receipt === 'individual' ? 'Хувь хүний eBarimt' : '';
    const body = [
      'Сайн байна уу? Дараах барааны нөөц болон захиалгын нөхцөлийг лавлаж байна.',
      '',
      ...items.map(({ name, quantity, price }) => `• ${name} × ${quantity} ш — ${price === null ? 'Үнэ лавлах' : money(price)} / ш`),
      `Барааны дүн: ${money(total)}`,
      '',
      `Нэр: ${customer}`,
      `Холбоо барих утас: ${contact}`,
      ...(delivery ? [`Хүргэлт: ${delivery.title}`, `Хаяг: ${address}`] : []),
      ...(delivery?.fee != null ? [`Хүргэлтийн төлбөр: ${money(delivery.fee)}`, `Хүргэлттэй дүн: ${money(total + delivery.fee)}`] : []),
      ...(receiptLabel ? [`Баримтын төрөл: ${receiptLabel}`] : []),
      'Нөөц, төлбөр, хүргэлтийн нөхцөлийг баталгаажуулж өгнө үү.',
    ].join('\n');
    setDraft(body);
    setStatus('Лавлагаа бэлэн боллоо. Мэйлээ шалгаад илгээнэ үү.');
  }

  return <>
    <p>{shop.checkout === 'disabled' ? 'Эх дэлгүүрийн онлайн төлбөр идэвхгүй байна.' : 'Төлбөрийн боломжийг MonCream-аас лавлана уу.'}</p>
    <form className="inquiry-form" onSubmit={prepare} onChange={() => { setDraft(''); setStatus(''); }}>
      <label>Таны нэр<Input className="store-input" name="customer" autoComplete="name" required minLength={2} maxLength={70} /></label>
      <label>Утасны дугаар<Input className="store-input" name="phone" type="tel" inputMode="numeric" pattern="[0-9]{8}" autoComplete="tel-national" required maxLength={8} /></label>
      <label>Хүлээн авах арга<select name="delivery" value={zoneId} onChange={(event) => setZoneId(event.target.value)}>
        <option value="">Дэлгүүрээс лавлах</option>
        {shop.delivery.map((option) => <option value={option.id} key={option.id}>{option.title}{option.fee === null ? '' : ` · ${money(option.fee)}`}</option>)}
      </select></label>
      {delivery && <label>Хүргэлтийн хаяг<textarea className="store-textarea" name="address" autoComplete="street-address" required minLength={5} maxLength={240} /></label>}
      {delivery?.fee != null && <div className="total"><span>Хүргэлттэй дүн</span><strong>{money(total + delivery.fee)}</strong></div>}
      <label>eBarimt-ийн төрөл<select name="receipt" defaultValue="">
        <option value="">Дараа нь лавлах</option><option value="individual">Хувь хүн</option><option value="organization">Байгууллага</option>
      </select></label>
      <small>Баримтын төрлийг дэлгүүрт мэдээлнэ.</small>
      <Button type="submit" className="action solid" variant="ghost">Лавлагаа бэлтгэх</Button>
    </form>
    {draft && <div className="inquiry-actions">
      <ActionLink href={mailto}><IconMail size={17} /> Мэйл нээх</ActionLink>
      <Button type="button" className="action line" variant="ghost" onClick={async () => {
        try { await navigator.clipboard.writeText(draft); setStatus('Лавлагааг хууллаа.'); }
        catch { setStatus('Хуулах боломжгүй байна. Мэйлээр үргэлжлүүлнэ үү.'); }
      }}><IconCopy size={17} /> Лавлагаа хуулах</Button>
    </div>}
    <span role="status">{status}</span>
    <a className="text-link" href={phoneHref(phone)}>{phone}</a>
  </>;
}