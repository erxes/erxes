import type { Db } from '@erxes/core-db';
import { publishCoreEvents } from '~/modules/events/events.service';
import { placeKey, type Spot } from './spots';

/** `core.stock.changed` for each place, with its products. */
export const announceStock = (
  client: Db,
  spots: Spot[],
  doc: { source: string; docType?: string; docId?: string },
) => {
  const places = new Map<string, Spot & { productIds: string[] }>();

  for (const spot of spots) {
    const place = places.get(placeKey(spot)) ?? { ...spot, productIds: [] };

    if (!place.productIds.includes(spot.productId)) place.productIds.push(spot.productId);
    places.set(placeKey(spot), place);
  }

  return publishCoreEvents(
    client,
    [...places.values()].map((place) => ({
      type: 'core.stock.changed' as const,
      payload: {
        productIds: place.productIds,
        branchId: place.branchId,
        departmentId: place.departmentId,
        source: doc.source,
        docType: doc.docType ?? null,
        docId: doc.docId ?? null,
      },
    })),
  );
};
