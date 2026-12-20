import type {
  PlaceInventory,
  StockBalance,
  StockLocation,
  StockLot,
  StockMove,
  Unit,
} from '@erxes/core-contract';
import { answers, reset } from '~/modules/loyalty/__tests__/loyaltyHarness';

// Core's stock as the product pages read it: one pharmacy in Ulaanbaatar, a product kept by lot,
// and a member who manages products unless a test narrows it. Requests and mounting are the
// loyalty harness's.

const NOW = '2026-12-01T08:00:00.000Z';

/** What the signed-in member may do (`useCan`); a test narrows it. */
export const member: { can: (action: string) => boolean } = {
  can: (action) => action === 'products.manage',
};

/** A request's JSON body as an object to spread into the answer; nothing for no body. */
export const bodyFields = (body: unknown): Record<string, unknown> =>
  typeof body === 'object' && body !== null ? Object.fromEntries(Object.entries(body)) : {};

export const PRODUCT_ID = 'product-paracetam1';
export const UB_ID = 'branch-ulaanbaatr1';
export const PHARMACY_ID = 'department-pharma1';

const unit = (id: string, kind: Unit['kind'], name: string): Unit => ({
  id,
  kind,
  typeId: `type-${kind}`,
  name,
  code: null,
  parentId: null,
  path: `/${id}/`,
  supervisorId: null,
  description: null,
  address: null,
  phone: null,
  email: null,
  createdAt: NOW,
  updatedAt: NOW,
  memberIds: [],
});

export const inventory = (fields: Partial<PlaceInventory> = {}): PlaceInventory => ({
  productId: PRODUCT_ID,
  branchId: UB_ID,
  departmentId: PHARMACY_ID,
  remainder: 0,
  cost: 0,
  soonIn: 0,
  soonOut: 0,
  expired: 0,
  held: 0,
  updatedAt: NOW,
  ...fields,
});

export const balance = (fields: Partial<StockBalance> = {}): StockBalance => ({
  productId: PRODUCT_ID,
  branchId: UB_ID,
  departmentId: PHARMACY_ID,
  locationId: null,
  locationName: null,
  lotId: null,
  lotNumber: null,
  expiresOn: null,
  heldAt: null,
  count: 0,
  ...fields,
});

export const move = (fields: Partial<StockMove> = {}): StockMove => ({
  id: 'move-000000000001',
  productId: PRODUCT_ID,
  branchId: UB_ID,
  departmentId: PHARMACY_ID,
  locationId: null,
  lotId: null,
  lotNumber: null,
  expiresOn: null,
  count: 0,
  cost: 0,
  soonIn: 0,
  soonOut: 0,
  date: NOW,
  createdAt: NOW,
  source: 'accounting',
  docType: 'receipt',
  docId: 'RC-1001',
  version: 1,
  ...fields,
});

export const location = (fields: Partial<StockLocation> = {}): StockLocation => ({
  id: 'location-shelf-a1',
  branchId: UB_ID,
  departmentId: PHARMACY_ID,
  name: 'Shelf A1',
  code: 'A-1',
  createdAt: NOW,
  archivedAt: null,
  ...fields,
});

export const lot = (fields: Partial<StockLot> = {}): StockLot => ({
  id: 'lot-0000000000001',
  productId: PRODUCT_ID,
  number: 'L2099-03',
  expiresOn: '2099-03-31',
  madeOn: null,
  heldAt: null,
  holdReason: null,
  createdAt: NOW,
  count: 10,
  ...fields,
});

/** The Accounting plugin, installed and on: moves name it as their source. */
export const ACCOUNTING = {
  name: 'accounting',
  manifest: { title: 'Accounting' },
  installation: { status: 'active' },
};

/** Ulaanbaatar and its Pharmacy, the organisation's only branch and department. */
export const serveUnits = () => {
  answers.set('GET /units', ({ query }) => ({
    data:
      query.get('kind') === 'branch'
        ? [unit(UB_ID, 'branch', 'Ulaanbaatar')]
        : [unit(PHARMACY_ID, 'department', 'Pharmacy')],
  }));
};

export const resetStock = () => {
  reset();
  member.can = (action) => action === 'products.manage';
};
