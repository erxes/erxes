import { useState, type FormEvent, type ReactElement } from 'react';
import { IconMail } from '@tabler/icons-react';
import { Button } from 'erxes-ui/components/button';
import { Input } from 'erxes-ui/components/input';
import { money, shop } from './catalog';
import { deliveryFee, deliveryOptions } from './delivery';
import { ActionLink } from './ui';

interface InquiryItem {
  name: string;
  price: number | null;
  quantity: number;
}

interface Customer {
  name: string;
  phone: string;
  address: string;
  receipt: 'individual' | 'organization';
}

export function CheckoutInquiry({ items, subtotal }: { items: InquiryItem[]; subtotal: number }): ReactElement {
  const [customer, setCustomer] = useState<Customer>();
  const [error, setError] = useState('');
  const [zone, setZone] = useState(deliveryOptions[0]?.id ?? 0);
  const option = deliveryOptions.find(({ id }) => id === zone);
  const fee = option ? deliveryFee(option, subtotal) : null;

  function prepare(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get('customer') ?? '').trim();
    const phone = String(fields.get('phone') ?? '').trim();
    const address = String(fields.get('address') ?? '').trim();
    if (!name || !/^\d{8}$/.test(phone) || !address || !option) {
      setError('Нэр, 8 оронтой утасны дугаар, хүргүүлэх хаягаа шалгана уу.');
      setCustomer(undefined);
      return;
    }
    const receipt = fields.get('receipt') === 'organization' ? 'organization' : 'individual';
    setError('');
    setCustomer({ name, phone, address, receipt });
  }

  const body = customer && option ? [
    'БОЗА · Захиалгын лавлагаа',
    `Нэр: ${customer.name}`, `Утас: ${customer.phone}`,
    `Хүргэлтийн бүс: ${option.title}`, `Хаяг: ${customer.address}`, '',
    ...items.map(({ name, quantity, price }) => `${name} × ${quantity} · ${price === null ? 'Үнэ лавлах' : money(price)}`),
    `Барааны дүн: ${money(subtotal)}`,
    ...(fee === null ? [] : [`Хүргэлтийн тооцоо: ${money(fee)}`, `Нийт тооцоо: ${money(subtotal + fee)}`]),
    customer.receipt === 'organization' ? 'eBarimt: Байгууллага' : 'eBarimt: Хувь хүн',
    'Захиалгын боломж, хүргэлт болон төлбөрийн мэдээллийг баталгаажуулж өгнө үү.',
  ].join('\n') : '';

  return <>
    <p>Захиалга, төлбөрийн нөхцөлөө дэлгүүртэй холбогдож баталгаажуулна уу.</p>
    <form className="inquiry-form" onSubmit={prepare} onChange={() => { setCustomer(undefined); setError(''); }}>
      <label>Таны нэр<Input className="store-input" name="customer" autoComplete="name" required maxLength={70} /></label>
      <label>Утасны дугаар<Input className="store-input" name="phone" type="tel" inputMode="numeric" autoComplete="tel-national" pattern="[0-9]{8}" required maxLength={8} /></label>
      <label>Хүргэлтийн бүс<select name="delivery" value={zone} onChange={(event) => setZone(Number(event.target.value))}>
        {deliveryOptions.map(({ id, title }) => <option value={id} key={id}>{title}</option>)}
      </select></label>
      <label>Хүргүүлэх хаяг<textarea name="address" className="store-textarea" autoComplete="street-address" rows={3} maxLength={225} required /></label>
      <div className="delivery-estimate">
        <div className="cart-total"><span>Хүргэлтийн тооцоо</span><strong>{fee === null ? 'Лавлах' : money(fee)}</strong></div>
        {fee !== null && <div className="cart-total"><span>Нийт тооцоо</span><strong>{money(subtotal + fee)}</strong></div>}
        <details><summary>Хүргэлтийн хуваарь</summary><p>{shop.schedule}</p></details>
      </div>
      <label>eBarimt баримт<select name="receipt"><option value="individual">Хувь хүн</option><option value="organization">Байгууллага</option></select></label>
      {error && <p role="alert">{error}</p>}
      <Button className="action solid" variant="ghost" type="submit">Захиалгын лавлагаа бэлтгэх</Button>
    </form>
    {customer && <div className="inquiry-actions" role="status">
      <p>Имэйлийн ноорог бэлэн. Мэдээллээ шалгаад дэлгүүрт илгээнэ үү.</p>
      <ActionLink href={`mailto:${shop.email}?subject=${encodeURIComponent('БОЗА · Захиалгын лавлагаа')}&body=${encodeURIComponent(body)}`}><IconMail size={18} /> Имэйл нээх</ActionLink>
    </div>}
  </>;
}
