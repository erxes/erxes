import {
  contactSearchQueries,
  memberQueries,
  productSearchQueries,
} from '@erxes/core-contract/client';
import { useContactOptions, useMemberOptions, useProductOptions, useTagOptions } from 'erxes-ui';
import { useContext } from 'react';
import { tagsQuery } from '~/modules/tags/useTags';
import { asList } from './builder/actionFieldSelects';
import { BuilderContext } from './builder/BuilderContext';
import { useRecordChoices } from './builder/ConditionsEditor';
import type { TestField } from './testData';

/** The records a test value's ids name (members, tags, contacts, products, a plugin's own). */
export const useTestRecords = ({ known, value }: TestField, search = '') => {
  const { subject } = useContext(BuilderContext);
  const ids = asList(value);
  const isMember = known?.type === 'member';
  const isTags = known?.type === 'tags';
  const contact = known?.refersTo === 'product' ? null : (known?.refersTo ?? null);
  const isProduct = known?.refersTo === 'product';

  const members = useMemberOptions(memberQueries, isMember, ids);
  const tags = useTagOptions(tagsQuery(subject ?? 'customer'), isTags);
  const contacts = useContactOptions(contactSearchQueries, contact, ids, search);
  const products = useProductOptions(productSearchQueries, isProduct, ids, search);
  const plugins = useRecordChoices(known ? [known] : []);

  const lookup = () => {
    if (isMember) return members;

    if (isTags) return tags;

    if (contact) return contacts;

    if (isProduct) return products;

    const options = known && plugins.recordsOf(known);

    return {
      options: options ?? [],
      loading: !options && !plugins.error,
      error: plugins.error ?? null,
    };
  };

  return { ids, lookup: lookup(), searches: Boolean(contact) || isProduct };
};
