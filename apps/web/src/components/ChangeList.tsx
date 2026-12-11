import type { ContentType, DataExtensionField, Tag } from '@erxes/core-contract';
import { memberQueries } from '@erxes/core-contract/client';
import { useQuery } from '@tanstack/react-query';
import { cn, editorText, type Member, memberName, textOf, useMembersById } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { fieldsQuery } from '~/modules/dataExtensions/dataQueries';
import { useTags } from '~/modules/tags/useTags';

/** Labels for the fields core records changes of. */
const FIELD_LABELS: Record<string, string> = {
  state: 'State',
  firstName: 'First name',
  middleName: 'Middle name',
  lastName: 'Last name',
  avatarUrl: 'Avatar',
  primaryEmail: 'Primary email',
  emails: 'Emails',
  primaryPhone: 'Primary phone',
  phones: 'Phones',
  sex: 'Sex',
  birthDate: 'Birth date',
  position: 'Position',
  department: 'Department',
  code: 'Code',
  description: 'Description',
  ownerId: 'Owner',
  tagIds: 'Tags',
  primaryName: 'Name',
  names: 'Names',
  website: 'Website',
  industry: 'Industry',
  size: 'Size',
  businessType: 'Business type',
  registrationNumber: 'Register number',
};

export interface Lookups {
  members: Map<string, Member>;
  tags: Map<string, Tag>;
  fields: Map<string, DataExtensionField>;
}

const listOf = (values: string[]) => values.join(', ');

type Translate = (key: string, fallback: string) => string;

/** A recorded value as text: names for owners, tags and options; `—` for empty. */
const formatValue = (field: string, value: unknown, lookups: Lookups, t: Translate): string => {
  if (
    value === null ||
    value === undefined ||
    value === '' ||
    (Array.isArray(value) && !value.length)
  ) {
    return '—';
  }

  if (field === 'ownerId' && typeof value === 'string') {
    const member = lookups.members.get(value);

    return member ? memberName(member) : t('a-team-member', 'a team member');
  }

  if (field === 'tagIds' && Array.isArray(value)) {
    return listOf(
      value.map((id) => lookups.tags.get(textOf(id))?.name ?? t('deleted-tag', 'a deleted tag')),
    );
  }

  if (field === 'description' && typeof value === 'string') {
    return editorText(value).replace(/\s+/g, ' ').slice(0, 120) || '—';
  }

  if (field === 'avatarUrl') {
    return t('image', 'image');
  }

  if (typeof value === 'boolean') {
    return value ? t('yes', 'Yes') : t('no', 'No');
  }

  if (Array.isArray(value)) {
    return listOf(value.map(textOf));
  }

  return textOf(value);
};

const fieldLabel = (field: string, lookups: Lookups, t: Translate) => {
  if (field.startsWith('customFields.')) {
    return (
      lookups.fields.get(field.slice('customFields.'.length))?.label ??
      t('deleted-property', 'A deleted property')
    );
  }

  return t(`fields.${field}`, FIELD_LABELS[field] ?? field);
};

/**
 * What changed, field by field: the old value struck through, then the new
 * one; a value set for the first time shows only the new one.
 */
export const ChangeList = ({
  changes,
  lookups,
  className,
}: {
  changes: Record<string, [unknown, unknown]>;
  lookups: Lookups;
  className?: string;
}) => {
  const { t } = useTranslation('common', { keyPrefix: 'activity' });

  return (
    <dl
      className={cn(
        'grid grid-cols-leading gap-x-3 gap-y-1 rounded-md bg-muted/60 px-2.5 py-1.5 text-xs',
        className,
      )}
    >
      {Object.entries(changes).map(([field, [before, after]]) => {
        const from = formatValue(field, before, lookups, t);
        const to = formatValue(field, after, lookups, t);

        return (
          <div key={field} className="contents">
            <dt className="text-muted-foreground">{fieldLabel(field, lookups, t)}</dt>
            <dd className="min-w-0 break-words text-foreground">
              {from !== '—' && (
                <>
                  <span className="text-muted-foreground line-through decoration-muted-foreground/60">
                    {from}
                  </span>
                  <span className="px-1 text-muted-foreground" aria-hidden="true">
                    →
                  </span>
                </>
              )}
              {to === '—' ? (
                <span className="text-muted-foreground italic">{t('cleared', 'cleared')}</span>
              ) : (
                to
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
};

/**
 * Names for the values in `changes` of a customer or company: owners, tags
 * and the fields older entries name by id (archived ones too).
 */
export const useChangeLookups = (
  contentType: ContentType,
  changes: (Record<string, [unknown, unknown]> | undefined)[],
  extraMemberIds: (string | null)[] = [],
): Lookups => {
  const { tags } = useTags(contentType);
  // Older entries name properties by id, which their Data Extensions fields kept.
  const fields = useQuery(fieldsQuery(`core.${contentType}`)).data?.data ?? [];
  const archivedFields = useQuery(fieldsQuery(`core.${contentType}`, true)).data?.data ?? [];

  const owners = changes.flatMap((change) =>
    (change?.ownerId ?? []).map((id) => (typeof id === 'string' ? id : null)),
  );

  const members = useMembersById([...extraMemberIds, ...owners], memberQueries);

  return {
    members,
    tags: new Map(tags.map((tag) => [tag.id, tag])),
    fields: new Map([...fields, ...archivedFields].map((field) => [field.id, field])),
  };
};
