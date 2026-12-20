import { STOCK_TRACKINGS } from '@erxes/core-db/enums';
import { z } from 'zod';

/**
 * How a product's stock is counted: in total (`none`), by lot with its expiry (`lot`), or one
 * unit per serial number (`serial`). Table-free, so a browser lists it without drizzle.
 */
export const ProductStockTracking = z.enum(STOCK_TRACKINGS);

export type ProductStockTracking = z.infer<typeof ProductStockTracking>;
