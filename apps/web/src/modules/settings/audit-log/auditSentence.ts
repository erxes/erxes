import type { AuditEntry } from '@erxes/core-contract';
import { formatMoney, formatter, textOf } from 'erxes-ui';

type Changes = Record<string, [unknown, unknown]>;

const ROLE: Record<string, string> = { owner: 'Owner', admin: 'Admin', member: 'Member' };

const value = (input: unknown) => {
  if (input === null || input === undefined || input === '') return 'empty';

  if (typeof input === 'string') return ROLE[input] ?? input;

  if (Array.isArray(input)) return input.length ? input.join(', ') : 'none';

  return JSON.stringify(input);
};

/** Field names as people say them: `primaryEmail` → "primary email", `customFields.x` → "a property". */
const fieldName = (field: string) =>
  field.startsWith('customFields.')
    ? 'a property'
    : field === 'tagIds'
      ? 'tags'
      : field.replace(/([A-Z])/g, ' $1').toLowerCase();

/** The fields an entry names: the keys of its changes, or of what an update sent. */
const fields = (changes: Record<string, unknown> | null) => {
  const names = Object.keys(changes ?? {}).map(fieldName);

  return names.length > 3
    ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`
    : names.join(', ');
};

/** A refund's amount; refunds recorded before invoices had other currencies were in MNT. */
const refundAmount = (metadata: Record<string, unknown>, language: string) =>
  typeof metadata.amount === 'number'
    ? formatMoney(
        metadata.amount,
        typeof metadata.currency === 'string' ? metadata.currency : 'MNT',
        language,
      )
    : '';

const humanize = (text: string) => text.replace(/[_.]/g, ' ');

/** Changes to the organisation's settings (`settings.*`). */
const settingSentence = (action: string, label: string, changes: Changes | null) => {
  switch (action) {
    case 'settings.files_changed':
      return 'changed the file upload settings';
    case 'settings.files_bucket_set':
      return `set new uploads to go to the bucket ${label}`;
    case 'settings.files_bucket_removed':
      return `set new uploads to go to the server again, instead of the bucket ${label}`;
    case 'settings.audit_retention_changed':
      return changes?.retentionDays
        ? `changed audit retention from ${value(changes.retentionDays[0])} to ${value(changes.retentionDays[1])} days`
        : 'changed audit retention';
  }

  return null;
};

/**
 * A member's correction to an owner's points (`loyalty.adjusted`: the target is the customer or
 * company, the label its programme) and changes to loyalty programmes (`loyalty_program.*`).
 */
const loyaltySentence = (entry: AuditEntry, label: string, language: string) => {
  const metadata = entry.metadata ?? {};

  switch (entry.action) {
    case 'loyalty.adjusted': {
      const points = typeof metadata.points === 'number' ? metadata.points : 0;
      const size = Math.abs(points);
      const count = `${formatter(language).number(size)} ${size === 1 ? 'point' : 'points'}`;
      const owner = `a ${entry.targetType ?? 'record'}`;

      return `${points < 0 ? `took ${count} from ${owner}` : `gave ${owner} ${count}`} in ${label}: ${textOf(metadata.reason)}`;
    }

    case 'loyalty_program.created':
      return `created the loyalty programme ${label}`;
    case 'loyalty_program.updated': {
      const changed = fields(metadata);

      return `updated the loyalty programme ${label}${changed ? `: ${changed}` : ''}`;
    }

    case 'loyalty_program.archived':
      return `archived the loyalty programme ${label}`;
  }

  return null;
};

const refundSentence = (
  action: string,
  label: string,
  metadata: Record<string, unknown>,
  language: string,
) => {
  const amount = refundAmount(metadata, language);

  if (action === 'payment.refund_failed')
    return `marked the refund of ${amount} of ${label} as failed`;

  return `refunded ${amount} of ${label}${metadata.method === 'manual' ? ' (paid back outside erxes)' : ''}: ${textOf(metadata.reason)}`;
};

/**
 * One readable sentence for an entry ("changed Bold's role from Member to
 * Admin"); the actor's name is shown next to it. Plugin actions read from
 * their names (`hr.employee.deleted` → "employee deleted"). Amounts read in `language`.
 */
export const auditSentence = (entry: AuditEntry, language: string): string => {
  const label = entry.targetLabel ?? entry.targetId ?? '';
  const changes = entry.changes;
  const metadata = entry.metadata ?? {};
  const [record = '', verb = ''] = entry.action.split('.');

  const setting =
    settingSentence(entry.action, label, changes) ?? loyaltySentence(entry, label, language);

  if (setting) return setting;

  switch (entry.action) {
    case 'auth.signed_in':
      return 'signed in';
    case 'auth.signed_out':
      return 'signed out';
    case 'audit.stream_created':
      return `started streaming the audit log to ${label} (${textOf(metadata.url)})`;
    case 'audit.stream_updated':
      return `changed audit log streaming to ${label}`;
    case 'audit.stream_paused':
      return `paused audit log streaming to ${label}`;
    case 'audit.stream_resumed':
      return `resumed audit log streaming to ${label}`;
    case 'audit.stream_removed':
      return `stopped streaming the audit log to ${label}`;
    case 'payment.refunded':
    case 'payment.refund_failed':
      return refundSentence(entry.action, label, metadata, language);
    case 'payment.default_gateway_changed':
      return entry.targetLabel
        ? `made ${entry.targetLabel} the default payment gateway`
        : 'cleared the default payment gateway';
    case 'auth.sign_in_failed':
      return `failed to sign in as ${label}${metadata.reason ? ` (${textOf(metadata.reason)})` : ''}`;
    case 'auth.password_changed':
    case 'auth.password_set':
      return `${entry.action === 'auth.password_set' ? 'set' : 'changed'} their password`;
    case 'organization.created':
      return `created the organization ${label}`;
    case 'organization.updated':
      return `changed the organization's ${fields(changes) || 'details'}`;
    case 'user.invited':
      return `invited ${label} as ${value(metadata.role)}`;
    case 'user.role_changed':
      return changes?.role
        ? `changed ${label}'s role from ${value(changes.role[0])} to ${value(changes.role[1])}`
        : `changed ${label}'s role`;
    case 'user.updated':
      return `updated ${label}'s ${fields(changes) || 'profile'}`;
    case 'user.password_set':
      return `set a new password for ${label}`;
    case 'user.disabled':
      return `deactivated ${label}`;
    case 'user.enabled':
      return `reactivated ${label}`;
    case 'audit.exported':
      return `exported the audit log (${value(metadata.rows)} entries, ${textOf(metadata.format ?? 'csv').toUpperCase()})`;
    case 'file.uploaded':
      return `uploaded ${label}`;
    case 'file.downloaded':
      return `downloaded ${label}`;
    case 'file.deleted':
      return `deleted the file ${label}`;
  }

  if (
    entry.source === 'core' &&
    ['customer', 'company', 'tag', 'field', 'field_group'].includes(record)
  ) {
    const noun =
      record === 'field' ? 'property' : record === 'field_group' ? 'property group' : record;

    if (verb === 'updated' && changes) return `updated ${noun} ${label}: ${fields(changes)}`;

    if (verb === 'merged') {
      const names = Array.isArray(metadata.mergedNames) ? metadata.mergedNames.map(textOf) : [];

      return `merged ${names.join(', ') || 'records'} into ${noun} ${label}`;
    }

    return `${humanize(verb)} ${noun} ${label}`.trim();
  }

  const action = entry.action.startsWith(`${entry.source}.`)
    ? entry.action.slice(entry.source.length + 1)
    : entry.action;

  return `${humanize(action)}${label ? ` · ${label}` : ''}${changes ? `: ${fields(changes)}` : ''}`;
};
