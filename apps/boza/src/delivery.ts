import { shop } from './catalog';

export const deliveryOptions = shop.delivery;
export type DeliveryOption = (typeof deliveryOptions)[number];

export function deliveryFee(option: DeliveryOption, subtotal: number): number | null {
  if (option.fee === null) return null;
  return option.publishedLimit !== null && subtotal >= option.publishedLimit ? 0 : option.fee;
}
