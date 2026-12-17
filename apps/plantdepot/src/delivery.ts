import { shop } from './catalog';

export const deliveryOptions = [
  ...shop.delivery.map((option) => ({
    id: String(option.id),
    label: 'Хүргэлтийн төлбөр лавлах',
    needsAddress: true,
    details: option.details,
    startingFee: option.fee,
  })),
  ...(shop.pickup ? [{ id: 'pickup', label: 'Дэлгүүрээс авах', needsAddress: false, details: shop.address, startingFee: null }] : []),
];

export const deliveryStartingFee = shop.delivery.reduce<number | null>((fee, option) =>
  option.fee === null ? fee : Math.min(fee ?? option.fee, option.fee), null);
