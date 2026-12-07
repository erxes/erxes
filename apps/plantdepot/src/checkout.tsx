import { useState, type FormEvent, type ReactElement } from 'react';
import { IconMail } from '@tabler/icons-react';
import { Button } from 'erxes-ui/components/button';
import { Input } from 'erxes-ui/components/input';
import { email, money } from './catalog';
import { ActionLink } from './ui';

interface InquiryItem {
  name: string;
  quantity: number;
  price: number | null;
}

interface Customer {
  name: string;
  phone: string;
}

export function CheckoutInquiry({ items, total }: { items: InquiryItem[]; total: number }): ReactElement {
  const [customer, setCustomer] = useState<Customer>();
  const [error, setError] = useState('');

  function prepare(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get('customer') ?? '').trim();
    const phone = String(fields.get('phone') ?? '').trim();
    if (!name || !/^\d{8}$/.test(phone)) {
      setError('Нэр болон 8 оронтой утасны дугаараа шалгана уу.');
      setCustomer(undefined);
      return;
    }
    setError('');
    setCustomer({ name, phone });
  }

  const body = customer ? [
    'Mandala Plant Depot · Захиалгын лавлагаа',
    `Нэр: ${customer.name}`, `Утас: ${customer.phone}`, '',
    ...items.map(({ name, quantity, price }) => `${name} × ${quantity} · ${price === null ? 'Үнэ лавлах' : money(price)}`),
    `Барааны дүн: ${money(total)}`,
    'Үлдэгдэл, хүргэлтийн төлбөр болон төлбөрийн мэдээллийг баталгаажуулж өгнө үү.',
  ].join('\n') : '';

  return <>
    <p>Дэлгүүртэй холбогдож захиалга, төлбөрийн нөхцөлөө баталгаажуулна уу.</p>
    <form className="inquiry-form" onSubmit={prepare} onChange={() => { setCustomer(undefined); setError(''); }}>
      <label>Таны нэр<Input className="store-input" name="customer" autoComplete="name" required maxLength={70} /></label>
      <label>Утасны дугаар<Input className="store-input" name="phone" type="tel" inputMode="numeric" autoComplete="tel-national" pattern="[0-9]{8}" required maxLength={8} /></label>
      {error && <p role="alert">{error}</p>}
      <Button className="action solid" variant="ghost" type="submit">Захиалгын лавлагаа бэлтгэх</Button>
    </form>
    {customer && <div className="inquiry-actions" role="status">
      <p>Имэйлийн ноорог бэлэн. Мэдээллээ шалгаад дэлгүүрт илгээнэ үү.</p>
      <ActionLink href={`mailto:${email}?subject=${encodeURIComponent('Mandala · Захиалгын лавлагаа')}&body=${encodeURIComponent(body)}`}><IconMail size={18} /> Имэйл нээх</ActionLink>
    </div>}
  </>;
}
