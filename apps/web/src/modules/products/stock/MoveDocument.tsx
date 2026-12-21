import type { StockMove } from '@erxes/core-contract';
import { useOpenRecord } from 'erxes-ui';
import { usePluginText } from '~/modules/plugins/pluginText';
import { usePluginRecordType } from '~/modules/plugins/usePluginRecordType';
import { useStockT } from './i18n';
import { en } from './i18n.en';

const isNamed = (docType: string): docType is keyof typeof en.moves.documents =>
  Object.hasOwn(en.moves.documents, docType);

/** `goodsSale` as `goods_sale`, the way record types are named. */
const snakeCase = (docType: string) =>
  docType.replaceAll(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

/** A type core has no word for, as people read it: `goods_sale` as "Goods sale". */
const readable = (docType: string) => {
  const words = snakeCase(docType).replaceAll(/[_-]+/g, ' ').trim();

  return words.charAt(0).toUpperCase() + words.slice(1);
};

/**
 * What a move's document is, never its id: a record the plugin's UI draws reads by its type's
 * title and opens in the side panel (`onOpen` runs first), any other by its kind.
 */
export const MoveDocument = ({ move, onOpen }: { move: StockMove; onOpen?: () => void }) => {
  const t = useStockT();
  const text = usePluginText();
  const { open, canOpen } = useOpenRecord();
  const contentType = `${move.source}:${snakeCase(move.docType)}`;
  const { entry } = usePluginRecordType(contentType);

  if (entry && canOpen) {
    return (
      <button
        type="button"
        className="hover:underline"
        onClick={() => {
          onOpen?.();
          open({ contentType, contentId: move.docId });
        }}
      >
        {text(entry.plugin, entry.type.title)}
      </button>
    );
  }

  return isNamed(move.docType) ? t(`moves.documents.${move.docType}`) : readable(move.docType);
};
