import {
  contactSearchQueries,
  memberQueries,
  orpc,
  productSearchQueries,
} from '@erxes/core-contract/client';
import { skipToken, useQuery } from '@tanstack/react-query';
import { useContactOptions, useMemberOptions, useProductOptions } from 'erxes-ui';
import { stringsOf, type ValueInputProps } from './inputProps';

/** Ids a value holds: one, or a list of them. */
export const idsOf = (value: ValueInputProps['value']) =>
  typeof value === 'string' ? [value] : stringsOf(value);

/** A custom object's records as options: the first 100, and the picked ones. */
const useCustomRecordOptions = (objectKey: string | null, picked: string[]) => {
  const first = useQuery(
    orpc.dataRecords.list.queryOptions({
      input: objectKey ? { objectKey, limit: 100 } : skipToken,
      staleTime: 30_000,
    }),
  );

  const byIds = useQuery(
    orpc.dataRecords.list.queryOptions({
      input:
        objectKey && picked.length ? { objectKey, ids: picked.join(','), limit: 100 } : skipToken,
      staleTime: 30_000,
    }),
  );

  const rows = [...(byIds.data?.data ?? []), ...(first.data?.data ?? [])];

  const options = new Map(
    rows.map((row) => [row.id, { value: row.id, label: row.label ?? row.id }]),
  );

  return {
    options: [...options.values()],
    loading: first.isPending && objectKey !== null,
    error: first.error ?? byIds.error,
  };
};

/**
 * The records a relation picks from, by the record type it links to, with the picked ones'
 * names; null for a record type with no lookup here (a plugin's).
 */
export const useRelationOptions = (target: string, picked: string[]) => {
  const [owner, type = ''] = target.split('.');

  const contactType =
    target === 'core.customer' ? 'customer' : target === 'core.company' ? 'company' : null;

  const contacts = useContactOptions(contactSearchQueries, contactType, picked);
  const products = useProductOptions(productSearchQueries, target === 'core.product', picked);
  const members = useMemberOptions(memberQueries, target === 'core.member', picked);
  const custom = useCustomRecordOptions(owner === 'custom' ? type : null, picked);

  if (contactType) return contacts;

  if (target === 'core.product') return products;

  if (target === 'core.member') return members;

  return owner === 'custom' ? custom : null;
};
