import { REFERENCE_PATTERN } from '@erxes/core-contract';
import { useQueries } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { referenceQuery } from '../references';

const handlesIn = (content: string) => [
  ...new Set(Array.from(content.matchAll(REFERENCE_PATTERN), ([, handle]) => handle ?? '')),
];

export const useReferenceLabels = (content: string) => {
  const { t } = useTranslation('assistant');
  const handles = handlesIn(content).filter(Boolean);

  const results = useQueries({
    queries: handles.map((handle) => referenceQuery(handle)),
  });

  const labels = new Map(
    handles.map((handle, index) => {
      const record = results[index]?.data;

      return [handle, record?.available ? record.label : t('reference.unavailable', 'Unavailable')];
    }),
  );

  return {
    /** The text with each record reference read as the record's name. */
    named: (text: string, escape: (label: string) => string = (label) => label) =>
      text.replace(REFERENCE_PATTERN, (_token, handle: string) => escape(labels.get(handle) ?? '')),
    /** A name is still being looked up, so `named` writes "Unavailable" for now. */
    pending: results.some((result) => result.isPending),
  };
};
