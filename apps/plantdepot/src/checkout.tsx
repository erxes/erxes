import { useState, type FormEvent, type ReactElement } from 'react';
import { IconMail } from '@tabler/icons-react';
import { Button } from 'erxes-ui/components/button';
import { Input } from 'erxes-ui/components/input';
import { email, money, shop } from './catalog';
import { deliveryOptions } from './delivery';
import { ActionLink } from './ui';

interface InquiryItem {
  name: string;
  quantity: number;
  price: number | null;
}

interface Customer {
  name: string;
  phone: string;
  receipt: 'individual' | 'organization';
  fulfillment: string;
  address: string;
}

export function CheckoutInquiry({ items, total }: { items: InquiryItem[]; total: number }): ReactElement {
  const [customer, setCustomer] = useState<Customer>();
  const [error, setError] = useState('');
  const [method, setMethod] = useState(deliveryOptions[0]?.id ?? '');
  const option = deliveryOptions.find(({ id }) => id === method);

  function prepare(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get('customer') ?? '').trim();
    const phone = String(fields.get('phone') ?? '').trim();
    const address = String(fields.get('address') ?? '').trim();
    if (!name || !/^\d{8}$/.test(phone) || !option || (option.needsAddress && !address)) {
      setError('Нэр, 8 оронтой утасны дугаар болон хүргэлтийн мэдээллээ шалгана уу.');
      setCustomer(undefined);
      return;
    }
    const receipt = fields.get('receipt') === 'organization' ? 'organization' : 'individual';
    setError('');
    setCustomer({ name, phone, receipt, fulfillment: option.label, address });
  }

  const body = customer ? [
    'Mandala Plant Depot · Захиалгын лавлагаа',
    `Нэр: ${customer.name}`, `Утас: ${customer.phone}`, `Хүлээн авах: ${customer.fulfillment}`,
    ...(customer.address ? [`Хаяг: ${customer.address}`] : []), '',
    ...items.map(({ name, quantity, price }) => `${name} × ${quantity} · ${price === null ? 'Үнэ лавлах' : money(price)}`),
    `Барааны дүн: ${money(total)}`,
    customer.receipt === 'organization' ? 'eBarimt: Байгууллага' : 'eBarimt: Хувь хүн',
    'Үлдэгдэл, хүргэлтийн төлбөр болон төлбөрийн мэдээллийг баталгаажуулж өгнө үү.',
  ].join('\n') : '';

  return <>
    <p>Дэлгүүртэй холбогдож захиалга, төлбөрийн нөхцөлөө баталгаажуулна уу.</p>
    <form className="inquiry-form" onSubmit={prepare} onChange={() => { setCustomer(undefined); setError(''); }}>
      <label>Таны нэр<Input className="store-input" name="customer" autoComplete="name" required maxLength={70} /></label>
      <label>Утасны дугаар<Input className="store-input" name="phone" type="tel" inputMode="numeric" autoComplete="tel-national" pattern="[0-9]{8}" required maxLength={8} /></label>
      <label>Хүлээн авах<select name="delivery" value={method} onChange={(event) => setMethod(event.target.value)}>
        {deliveryOptions.map(({ id, label }) => <option value={id} key={id}>{label}</option>)}
      </select></label>
      {option && <div className="fulfillment-note">
        {option.startingFee !== null && <strong>Хүргэлт {money(option.startingFee)}-с</strong>}
        {option.details && <p>{option.details}</p>}
        {option.needsAddress && shop.deliveryPolicy && <details><summary>Хүргэлтийн хугацаа, нөхцөл</summary><p>{shop.deliveryPolicy}</p></details>}
      </div>}
      {option?.needsAddress && <label>Хүргүүлэх хаяг<textarea className="store-textarea" name="address" autoComplete="street-address" rows={3} maxLength={225} required /></label>}
      <label>eBarimt баримт<select name="receipt"><option value="individual">Хувь хүн</option><option value="organization">Байгууллага</option></select></label>
      {error && <p role="alert">{error}</p>}
      <Button className="action solid" variant="ghost" type="submit">Захиалгын лавлагаа бэлтгэх</Button>
    </form>
    {customer && <div className="inquiry-actions" role="status">
      <p>Имэйлийн ноорог бэлэн. Мэдээллээ шалгаад дэлгүүрт илгээнэ үү.</p>
      <ActionLink href={`mailto:${email}?subject=${encodeURIComponent('Mandala · Захиалгын лавлагаа')}&body=${encodeURIComponent(body)}`}><IconMail size={18} /> Имэйл нээх</ActionLink>
    </div>}
  </>;
}
