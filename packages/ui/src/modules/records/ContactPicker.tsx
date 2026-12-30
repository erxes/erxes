import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDebounce } from 'use-debounce';
import { Avatar } from '../../components/avatar';
import { Combobox } from '../../components/combobox';
import { readImage } from '../../utils/core';
import { EntityPicker } from '../pickers/EntityPicker';
import { ContactLink } from './ContactLink';
import {
  companyTitle,
  type ContactQueries,
  type ContactSearch,
  type ContactSearchQueries,
  customerTitle,
} from './contacts';
import { LinkedRow } from './LinkedRow';

/** Which contacts a picker lists: core's customers or its companies. */
export type TContactKind = 'customer' | 'company';

interface IContactOption {
  id: string;
  name: string;
  avatarUrl: string | null;
}

/** Up to 20 customers or companies: those matching `search`, or the ones with `ids`. */
const useContactRows = (
  contacts: ContactSearchQueries,
  kind: TContactKind,
  { search, ids }: ContactSearch,
) => {
  const input = { search: search || undefined, ids };
  const enabled = !ids || ids.length > 0;

  const customers = useQuery({
    ...contacts.customers(input),
    enabled: enabled && kind === 'customer',
    placeholderData: (previous) => previous,
  });

  const companies = useQuery({
    ...contacts.companies(input),
    enabled: enabled && kind === 'company',
    placeholderData: (previous) => previous,
  });

  if (kind === 'customer') {
    return {
      data: customers.data?.data.map((customer): IContactOption => ({
        id: customer.id,
        name: customerTitle(customer),
        avatarUrl: customer.avatarUrl,
      })),
      isPending: customers.isPending,
      error: customers.error,
    };
  }

  return {
    data: companies.data?.data.map((company): IContactOption => ({
      id: company.id,
      name: companyTitle(company),
      avatarUrl: company.avatarUrl,
    })),
    isPending: companies.isPending,
    error: companies.error,
  };
};

/**
 * A picker's searchable list of customers or companies, the picked first.
 * Searched on the server; `contacts` is `contactSearchQueries` from
 * `@erxes/core-contract/client`.
 */
export const SelectContactContent = ({
  kind,
  value,
  onValueChange,
  contacts,
  multiple = true,
  noneLabel,
}: {
  kind: TContactKind;
  value: string[];
  onValueChange: (ids: string[]) => void;
  contacts: ContactSearchQueries;
  multiple?: boolean;
  noneLabel?: string;
}) => {
  const [search, setSearch] = useState('');
  const [debounced] = useDebounce(search.trim(), 500);
  const placeholder = kind === 'customer' ? 'Unnamed customer' : 'Unnamed company';

  const selected = useContactRows(contacts, kind, { ids: value });
  const matches = useContactRows(contacts, kind, { search: debounced });

  const found = matches.data ?? [];

  // The picked ones the search did not find stay listed.
  const items = [
    ...(selected.data ?? []).filter(
      (option) => value.includes(option.id) && !found.some((match) => match.id === option.id),
    ),
    ...found,
  ];

  return (
    <EntityPicker
      multiple={multiple}
      noneLabel={noneLabel}
      items={items}
      itemKey={(option) => ({ id: option.id, label: option.name })}
      renderItem={(option) => (
        <>
          <Avatar>
            <Avatar.Image src={readImage(option.avatarUrl ?? undefined)} />
            <Avatar.Fallback>{option.name.charAt(0)}</Avatar.Fallback>
          </Avatar>
          <Combobox.Value value={option.name} placeholder={placeholder} />
        </>
      )}
      value={value}
      onValueChange={onValueChange}
      onSearchChange={setSearch}
      loading={matches.isPending}
      error={matches.error ?? selected.error}
    />
  );
};

type RelationProps = {
  kind: TContactKind;
  value: string[];
  /** Picks several unless `multiple` is false; then a pick replaces the one linked. */
  onValueChange?: (ids: string[]) => void;
  /** `contactQueries` and `contactSearchQueries` from `@erxes/core-contract/client`. */
  contacts: ContactQueries;
  contactSearch: ContactSearchQueries;
  multiple?: boolean;
  /** With `multiple` false: the choice that takes the linked one away, such as "No customer". */
  noneLabel?: string;
  scope: string;
  disabled?: boolean;
};

/** The row's words for its kind of contact. */
const useRelationLabels = (kind: TContactKind) => {
  const { t } = useTranslation('common', { keyPrefix: 'side-panel' });
  const emptyLabel = t('not-specified', 'Not specified');

  return kind === 'company'
    ? {
        emptyLabel,
        addLabel: t('add-company', 'Add company'),
        changeLabel: t('edit-companies', 'Edit companies'),
      }
    : {
        emptyLabel,
        addLabel: t('add-customer', 'Add customer'),
        changeLabel: t('edit-customers', 'Edit customers'),
      };
};

/**
 * A record's customers or companies in a side panel field.
 * Put it in a `cell={false}` field. The first one's name opens it, and the rest of the row adds,
 * changes or shows the others (`+2`). Without `onValueChange` it only shows them. Core's panels
 * and plugin records draw contacts with it.
 */
export const ContactRelationInput = ({
  kind,
  value,
  contacts,
  contactSearch,
  multiple = true,
  noneLabel,
  scope,
  disabled = false,
  onValueChange,
}: RelationProps) => {
  const [open, setOpen] = useState(false);
  const labels = useRelationLabels(kind);
  const contentType = kind === 'company' ? 'core:company' : 'core:customer';
  const [first] = value;

  const linkTo = (id: string) => (
    <ContactLink key={id} contentType={contentType} contentId={id} contacts={contacts} />
  );

  let picker = null;

  if (onValueChange) {
    picker = (
      <SelectContactContent
        kind={kind}
        value={value}
        contacts={contactSearch}
        multiple={multiple}
        noneLabel={noneLabel}
        onValueChange={(ids) => {
          if (disabled) return;

          onValueChange(ids);

          if (!multiple) setOpen(false);
        }}
      />
    );
  } else if (value.length > 1) {
    picker = <div className="flex flex-col items-start gap-1 p-2">{value.map(linkTo)}</div>;
  }

  return (
    <LinkedRow
      {...labels}
      link={first ? linkTo(first) : null}
      moreCount={Math.max(0, value.length - 1)}
      picker={picker}
      scope={scope}
      open={open}
      onOpenChange={setOpen}
      disabled={disabled}
    />
  );
};
