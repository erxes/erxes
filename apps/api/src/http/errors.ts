import { ERRORS, type ErrorCode } from '@erxes/core-contract';
import { caller } from '@erxes/core-db';
import { ORPCError, type ValidationError } from '@orpc/server';
import type { NextFunction, Request, Response } from 'express';
import { DatabaseError } from 'pg';
import { z } from 'zod';

type DataOf<C extends ErrorCode> = (typeof ERRORS)[C] extends { data: infer S extends z.ZodType }
  ? z.input<S>
  : undefined;

/**
 * An error the API answers with: one of the contract's codes (`ERRORS` in
 * `@erxes/core-contract`), with the status and the `data` it declares. The
 * only place core makes an `ORPCError`, besides the filter compiler it shares
 * with plugins (`invalidFilter` in `@erxes/plugin-sdk/filter`). A procedure that declares the code
 * answers with it as a defined error, typed for the client.
 */
export const fail = <C extends ErrorCode>(
  code: C,
  message: string,
  ...[data]: undefined extends DataOf<C> ? [data?: DataOf<C>] : [data: DataOf<C>]
) => new ORPCError(code, { status: ERRORS[code].status, message, data, defined: true });

export const notFound = (what: string) => fail('NOT_FOUND', `${what} not found`);

const lackingSide = (permission: string) => {
  const who = caller();

  if (who.type !== 'user' || !who.onBehalfOf) return undefined;

  return who.onBehalfOf.agentAllows.includes(permission) ? 'member' : 'agent';
};

export const lackingMessage = (permission: string, lacking: 'member' | 'agent') =>
  lacking === 'agent'
    ? `The agent's access doesn't allow ${permission}`
    : `You don't have ${permission}, so the agent can't do it for you`;

export const notAllowed = (
  permission: string,
  message = "Your role doesn't allow this",
  lacking: 'member' | 'agent' | undefined = lackingSide(permission),
) => {
  if (!lacking) return fail('NOT_ALLOWED', message, { permission });

  return fail('NOT_ALLOWED', lackingMessage(permission, lacking), { permission, lacking });
};

export const inputIssues = ({ issues }: Pick<ValidationError, 'issues'>) => ({
  issues: issues.map((issue) => ({
    path: (issue.path ?? []).flatMap((segment) => {
      const key = typeof segment === 'object' ? segment.key : segment;

      return typeof key === 'symbol' ? [] : [key];
    }),
    message: issue.message,
  })),
});

/** Input the contract refuses (oRPC's `ValidationError`, or a `ZodError`): its issues, path by path. */
export const invalidInput = (error: Pick<ValidationError, 'issues'>) =>
  fail('INVALID_INPUT', 'The request is not valid', inputIssues(error));

/** The pg error behind a Drizzle error (DrizzleQueryError wraps it in `cause`). */
const databaseError = (error: unknown, depth = 0): DatabaseError | undefined => {
  if (error instanceof DatabaseError) return error;

  return error instanceof Error && depth < 4 ? databaseError(error.cause, depth + 1) : undefined;
};

/** The SQLSTATE of the pg error behind `error`, e.g. 23505 for a unique violation. */
export const pgCode = (error: unknown) => databaseError(error)?.code;

/** The constraint or index the pg error behind `error` names, if any. */
export const pgConstraint = (error: unknown) => databaseError(error)?.constraint;

/**
 * The unique indexes and foreign keys input can run into, by constraint name:
 * the input field and what to tell the caller. A unique violation answers
 * `TAKEN`, a foreign key violation `INVALID_REFERENCE`.
 */
const CONSTRAINTS: Record<string, { field: string; message: string }> = {
  core_customers_org_primary_email_key: {
    field: 'primaryEmail',
    message: 'A customer with this email already exists',
  },
  core_customers_org_primary_phone_key: {
    field: 'primaryPhone',
    message: 'A customer with this phone already exists',
  },
  core_customer_logins_org_kind_value_key: {
    field: 'value',
    message: 'Another customer signs in with this',
  },
  core_companies_org_primary_name_key: {
    field: 'primaryName',
    message: 'A company with this name already exists',
  },
  core_tags_org_type_name_key: { field: 'name', message: 'A tag with this name already exists' },
  core_ebarimt_product_groups_main_key: {
    field: 'mainProductId',
    message: 'This product is the main product of another group',
  },
  core_ebarimt_product_groups_main_fkey: { field: 'mainProductId', message: 'No such product' },
  core_ebarimt_product_groups_sub_fkey: { field: 'subProductId', message: 'No such product' },
  core_email_templates_org_name_key: {
    field: 'name',
    message: 'A template with this name already exists',
  },
  core_exchange_rates_org_pair_date_key: {
    field: 'date',
    message: 'This currency already has a rate on this day',
  },
  core_integration_connections_org_key_name_key: {
    field: 'name',
    message: 'Another connection of this integration has this name',
  },
  core_lead_stages_org_name_key: {
    field: 'name',
    message: 'A stage with this name already exists',
  },
  core_field_groups_org_type_code_key: {
    field: 'code',
    message: 'A group with this code already exists',
  },
  core_fields_org_type_code_key: {
    field: 'code',
    message: 'A field with this code already exists',
  },
  core_fields_org_type_label_key: {
    field: 'label',
    message: 'A field with this label already exists',
  },
  core_product_categories_org_parent_name_key: {
    field: 'name',
    message: 'A category without a code has this name here; give one of them a code',
  },
  core_product_categories_org_code_key: {
    field: 'code',
    message: 'Another category has this code',
  },
  core_products_org_code_key: { field: 'code', message: 'Another product has this code' },
  core_stock_locations_org_place_name_key: {
    field: 'name',
    message: 'Another shelf in this place has this name',
  },
  core_stock_locations_org_code_key: { field: 'code', message: 'Another shelf has this code' },
  core_users_org_email_key: {
    field: 'email',
    message: 'A team member with this email already exists',
  },
  core_organizations_subdomain_key: {
    field: 'subdomain',
    message: 'Another workspace has this subdomain',
  },
  core_customers_owner_id_fkey: { field: 'ownerId', message: 'The owner is not a team member' },
  core_companies_owner_id_fkey: { field: 'ownerId', message: 'The owner is not a team member' },
  core_customers_lead_stage_id_fkey: { field: 'leadStageId', message: 'No such lead stage' },
  core_companies_lead_stage_id_fkey: { field: 'leadStageId', message: 'No such lead stage' },
  core_fields_group_id_fkey: { field: 'groupId', message: 'No such field group' },
  core_products_category_fkey: { field: 'categoryId', message: 'No such category' },
  core_product_categories_parent_fkey: { field: 'parentId', message: 'No such category' },
  core_users_role_fkey: { field: 'role', message: 'No such role' },
  core_assistant_messages_pkey: {
    field: 'message.id',
    message: 'This message is already in the thread',
  },
  core_org_units_org_kind_code_key: {
    field: 'code',
    message: 'Another unit of this kind has this code',
  },
  core_data_objects_org_key_key: {
    field: 'key',
    message: 'An object with this key already exists',
  },
  core_data_fields_org_type_key_key: {
    field: 'key',
    message: 'This record type already has a field with this key',
  },
  core_data_field_groups_org_type_code_key: {
    field: 'code',
    message: 'This record type already has a group with this code',
  },
  core_data_fields_group_id_fkey: { field: 'groupId', message: 'No such field group' },
  core_org_unit_types_org_kind_code_key: {
    field: 'code',
    message: 'Another unit type of this kind has this code',
  },
};

/**
 * A unique or foreign key violation the caller caused, as the error it
 * means; anything else as it is. Every procedure's errors pass through it
 * (`unscoped` in `~/orpc`).
 */
export const fromDatabase = (error: unknown) => {
  const pg = databaseError(error);

  // Row level security refused a key's new row: its contact limits (core_api_key_rows).
  const who = caller();

  if (
    pg?.code === '42501' &&
    pg.message.includes('row-level security') &&
    who.type === 'user' &&
    who.key
  ) {
    return fail('KEY_NOT_ALLOWED', "This key can't write a contact outside its limits", {
      rule: 'rows',
    });
  }

  const known = pg?.constraint ? CONSTRAINTS[pg.constraint] : undefined;

  if (!known) return error;

  if (pg?.code === '23505') return fail('TAKEN', known.message, { field: known.field });

  if (pg?.code === '23503') return fail('INVALID_REFERENCE', known.message, { field: known.field });

  return error;
};

/**
 * Express's error handler, for what fails outside oRPC (Express routes, auth,
 * body parsing): the same body oRPC sends, or a logged 500.
 */
const TooLarge = z.object({ type: z.literal('entity.too.large'), limit: z.number() });

const fromBodyParser = (error: unknown) => {
  if (error instanceof SyntaxError && 'body' in error) {
    return fail('INVALID_JSON', 'The request body is not valid JSON');
  }

  const tooLarge = TooLarge.safeParse(error);

  if (!tooLarge.success) return fromDatabase(error);

  const maxSizeMb = tooLarge.data.limit / (1024 * 1024);

  return fail('REQUEST_TOO_LARGE', `Requests can be up to ${maxSizeMb} MB`, { maxSizeMb });
};

export const answerError = (error: unknown, req: Request, res: Response, _next: NextFunction) => {
  const known = fromBodyParser(error);

  if (known instanceof ORPCError) {
    res.status(known.status).json(known.toJSON());

    return;
  }

  req.log.error({ err: error }, 'unhandled error');
  res.status(500).json({
    defined: false,
    code: 'INTERNAL_SERVER_ERROR',
    status: 500,
    message: 'Something went wrong',
  });
};
