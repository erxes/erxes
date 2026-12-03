/**
 * Older clients (e.g. MSM's webshop) still create POS invoices with the
 * "pos:orders" contentType from when POS was its own plugin. There is no
 * "pos" plugin any more: POS payment callbacks are handled by sales, so
 * those invoices are routed there.
 */
const LEGACY_CONTENT_TYPES: Record<string, string> = {
  'pos:orders': 'sales:pos.orders',
};

// How long a routed legacy callback waits, so the client's own payment
// recording normally lands first and the callback finds nothing to do.
const LEGACY_CALLBACK_DELAY_MS = 60 * 1000;

export const resolveContentType = (contentType: string): string =>
  LEGACY_CONTENT_TYPES[contentType] || contentType;

/**
 * Where a paid invoice's callback goes, and how long it waits: only a
 * callback routed from a legacy contentType waits.
 */
export const paidCallbackRoute = (contentType: string) => {
  const routed = resolveContentType(contentType);

  return {
    contentType: routed,
    delay: routed === contentType ? undefined : LEGACY_CALLBACK_DELAY_MS,
  };
};
