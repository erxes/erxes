import { moduleWords } from '~/lib/moduleWords';
import { en } from './i18n.en';
import { mn } from './i18n.mn';

/** The stock screens' translator: a product's Stock tab, Lots and Settings › Stock locations. */
export const useStockT = moduleWords('core-stock', en, mn);

export type StockT = ReturnType<typeof useStockT>;
