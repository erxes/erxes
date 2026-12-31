import { keyLabel } from '@erxes/core-contract';
import { useTranslation } from 'react-i18next';

/** A label's key in `data-label`: "For (record id)" is `for-record-id`. */
export const labelKey = (label: string) =>
  label
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-|-$/g, '');

/**
 * An event value's label in the UI's language. The API names values in English, so only other
 * languages list them (`data-label`); plugins' and learned labels show as they are.
 */
export const useDataLabel = () => {
  const { t } = useTranslation('automations');

  return (label: string) => {
    const key = labelKey(label);

    return key ? t(`data-label.${key}`, label) : label;
  };
};

/** One of a field's fixed values (`cash`) as a person reads it. */
export const useChoiceLabel = () => {
  const { t } = useTranslation('automations');

  return (value: string) => t(`data-label.${labelKey(value)}`, keyLabel(value));
};
