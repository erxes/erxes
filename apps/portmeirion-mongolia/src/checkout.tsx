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

export const hasPublishedQPay = shop.checkout === 'enabled' &&
  shop.methods.some((method) => ['qpay', 'qpay2'].includes(method.provider) && method.status === 'enabled');

export function CheckoutInquiry({ items, total }: { items: InquiryItem[]; total: number }): ReactElement {
  const [draft, setDraft] = useState('');
  const [status, setStatus] = useState('');
  const mailto = draft ? `mailto:${email}?subject=${encodeURIComponent('Portmeirion Mongolia — Захиалгын лавлагаа')}&body=${encodeURIComponent(draft)}` : '';

  function prepare(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const customer = String(fields.get('customer') ?? '').trim();
    const contact = String(fields.get('phone') ?? '').trim();
    if (customer.length < 2 || !/^\d{8}$/.test(contact)) {
      setStatus('Нэр болон 8 оронтой утасны дугаараа шалгана уу.');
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
      ...(receiptLabel ? [`Баримтын төрөл: ${receiptLabel}`] : []),
      'Нөөц, төлбөр, хүргэлтийн нөхцөлийг баталгаажуулж өгнө үү.',
    ].join('\n');
    setDraft(body);
    setStatus('Лавлагаа бэлэн боллоо. Мэйлээ шалгаад илгээнэ үү.');
  }

  return <>
    <p>{hasPublishedQPay ? 'Онлайн төлбөрийг баталгаажуулахын тулд дэлгүүртэй холбогдоно уу.' : 'Эх дэлгүүрийн онлайн төлбөр идэвхгүй байна. Сагсан дахь бараагаа дэлгүүрээс лавлах боломжтой.'}</p>
    <form className="inquiry-form" onSubmit={prepare} onChange={() => { setDraft(''); setStatus(''); }}>
      <label>Таны нэр<Input className="store-input" name="customer" autoComplete="name" required minLength={2} maxLength={70} /></label>
      <label>Утасны дугаар<Input className="store-input" name="phone" type="tel" inputMode="numeric" pattern="[0-9]{8}" autoComplete="tel-national" required maxLength={8} /></label>
      <label>eBarimt-ийн төрөл<select name="receipt" defaultValue="">
        <option value="">Дараа нь лавлах</option><option value="individual">Хувь хүн</option><option value="organization">Байгууллага</option>
      </select></label>
      <small>Баримтын төрлийг дэлгүүрт мэдээлнэ. Төлбөр баталгаажсаны дараа дэлгүүр бодит баримт олгоно.</small>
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