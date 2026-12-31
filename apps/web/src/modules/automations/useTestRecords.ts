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
import { isObject } from './builder/jsonModel';
import type { TestField } from './testData';
import { usePickList } from './usePickList';

/** What a test value's ids name: members, tags, contacts, products, core's lists, a plugin's own. */
export const useTestRecords = ({ known, value, whole }: TestField, search = '') => {
  const { subject } = useContext(BuilderContext);
  const ids = asList(isObject(value) ? value.id : value);
  const isMember = known?.type === 'member';
  const isTags = known?.type === 'tags';
  const contact = known?.refersTo === 'product' ? null : (known?.refersTo ?? null);
  const isProduct = known?.refersTo === 'product' || known?.pickFrom === 'product';

  const members = useMemberOptions(memberQueries, isMember, ids);
  const tags = useTagOptions(tagsQuery(subject ?? 'customer'), isTags);
  const contacts = useContactOptions(contactSearchQueries, contact, ids, search);
  const products = useProductOptions(productSearchQueries, isProduct, ids, search);
  const picks = usePickList(known?.pickFrom === 'product' ? undefined : known?.pickFrom);
  const plugins = useRecordChoices(known ? [known] : []);

  const lookup = () => {
    if (isMember) return members;

    if (isTags) return tags;

    if (contact) return contacts;

    if (isProduct) return products;

    if (known?.pickFrom) return picks;

    const options = known && plugins.recordsOf(known);

    return {
      options: options ?? [],
      loading: !options && !plugins.error,
      error: plugins.error ?? null,
    };
  };

  return {
    ids,
    lookup: lookup(),
    searches: Boolean(contact) || isProduct,
    /** What the payload holds for an id picked. */
    heldValue: (id: string) => {
      if (!whole) return id;

      const option = picks.options.find((item) => item.value === id);

      return option?.record ?? { id, name: option?.label ?? id };
    },
  };
};
