import {
  ASKS_EXTENSION,
  ASKS_WITH_EXTENSION,
  ChangeEffect,
  coreContract,
  READS_EXTENSION,
} from '@erxes/core-contract';
import {
  type AnyContractProcedure,
  type AnySchema,
  getEventIteratorSchemaDetails,
  isContractProcedure,
} from '@orpc/contract';
import { ZodToJsonSchemaConverter } from '@orpc/zod/zod4';
import { z } from 'zod';

export interface ApiProcedure {
  name: string;
  method: string;
  path: string;
  summary: string;
  description: string;
  input: Record<string, unknown>;
  changes: boolean;
  /** Why an agent in a chat asks the member before it runs, if it does. */
  asks: ChangeEffect | null;
  /** The input field without which it needn't ask. */
  asksWith?: string | undefined;
  /** It makes a record and answers with it. */
  creates: boolean;
  denied: boolean;
  /** Throws what is wrong with the input, for one whose schema core holds outside its contract. */
  check?: (input: Record<string, unknown>) => void;
  /** Whether a call with this input only reads, for one that may do either. */
  readsWith?: (input: Record<string, unknown>) => boolean;
}

/** Sign-in, of members and customers: kept from every agent with the credential guard below. */
const SIGN_IN_GROUPS = new Set(['auth', 'customerAuth', 'customerAccount', 'oauthConsent']);

/** Where people act themselves when nobody approves an agent's writes (`needsPerson`). */
const PEOPLE_GROUPS = new Set(['assistant', 'saas', 'plugins']);

const AGENT_READ_PROCEDURES = new Set(['plugins.list']);

const PEOPLE_PROCEDURES = new Set([
  'assistantWorks.answer',
  'roles.create',
  'roles.update',
  'roles.remove',
  'users.invite',
  'users.inviteMany',
  'users.resendInvitation',
  'users.allowSignIn',
  'users.update',
  'users.setPassword',
  'users.disable',
  'users.enable',
  'broadcasts.test',
  'broadcasts.send',
  'broadcasts.schedule',
  'broadcasts.resume',
  'broadcasts.cancel',
  'broadcastSchedules.start',
  'broadcastSchedules.resume',
  'audit.updateSettings',
  'audit.streams',
  'audit.createStream',
  'audit.updateStream',
  'audit.removeStream',
  'audit.testStream',
  'files.settings',
  'files.updateSettings',
  'files.saveBucket',
  'files.removeBucket',
  'integrations.authorize',
  'integrations.connect',
  'integrations.update',
  'integrations.remove',
  'payments.saveSettings',
  'webhooks.create',
  'webhooks.update',
  'webhooks.rotateSecret',
]);

/** Sending, access and security settings: a person does them when nobody approves each write. */
export const needsPerson = (name: string) =>
  !AGENT_READ_PROCEDURES.has(name) &&
  (PEOPLE_GROUPS.has(name.split('.')[0] ?? '') || PEOPLE_PROCEDURES.has(name));

const MarkedRead = z.object({ [READS_EXTENSION]: z.literal(true) });

/** Does a call change data: anything but a GET, unless its OpenAPI operation is marked a read. */
export const changesData = (method: string, operation: unknown) =>
  method.toUpperCase() !== 'GET' && !MarkedRead.safeParse(operation).success;

const MarkedAsk = z.object({
  [ASKS_EXTENSION]: ChangeEffect,
  [ASKS_WITH_EXTENSION]: z.string().optional(),
});

/** What nobody can take back: a route that says so, and a DELETE (`restoredBy` finds the rest). */
export const asksOf = (
  method: string,
  operation: unknown,
): Pick<ApiProcedure, 'asks' | 'asksWith'> => {
  const marked = MarkedAsk.safeParse(operation).data;

  if (marked) return { asks: marked[ASKS_EXTENSION], asksWith: marked[ASKS_WITH_EXTENSION] };

  return { asks: method.toUpperCase() === 'DELETE' ? 'permanent' : null };
};

type RouteSpec = AnyContractProcedure['~orpc']['route']['spec'];

const operationOf = (spec: RouteSpec) => (typeof spec === 'function' ? spec({}) : spec);

export const wordsOf = (name: string) =>
  name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .replace(/[_-]/g, ' ')
    .toLowerCase();

export const isCredentialName = (name: string) => {
  const spaced = wordsOf(name);

  return (
    /\b(auth|authentication|authorization|passwords?|tokens?|credentials?|secrets?|oauth|sso|otp)\b/.test(
      spaced,
    ) || /\b(api|private|public|consumer|access|signing|encryption|client) key\b/.test(spaced)
  );
};

const namesIn = (schema: unknown, seen = new Set<unknown>()): string[] => {
  if (typeof schema !== 'object' || schema === null || seen.has(schema)) return [];

  seen.add(schema);

  const own =
    'properties' in schema && typeof schema.properties === 'object' && schema.properties !== null
      ? Object.keys(schema.properties)
      : [];

  return [...own, ...Object.values(schema).flatMap((value) => namesIn(value, seen))];
};

const converter = new ZodToJsonSchemaConverter({ maxLazyDepth: 2 });

const isSchema = (value: unknown): value is AnySchema =>
  typeof value === 'object' && value !== null && '~standard' in value;

/** An `eventIterator` output: for a page that stays open, not a one-shot call. */
const isStream = (procedure: AnyContractProcedure) => {
  const schema: unknown = procedure['~orpc'].outputSchema;

  return isSchema(schema) && getEventIteratorSchemaDetails(schema) !== undefined;
};

/** The JSON schema of what a zod schema takes. */
export const inputSchemaOf = (schema: AnySchema) =>
  converter.convert(schema, { strategy: 'input' })[1];

const jsonSchema = (procedure: AnyContractProcedure, strategy: 'input' | 'output') => {
  const schema: unknown =
    strategy === 'input' ? procedure['~orpc'].inputSchema : procedure['~orpc'].outputSchema;

  return isSchema(schema) ? converter.convert(schema, { strategy })[1] : {};
};

export const carriesCredentials = (schemas: unknown[]) =>
  schemas.flatMap((schema) => namesIn(schema)).some(isCredentialName);

const IntegerOrNull = z.object({
  anyOf: z.tuple([z.object({ type: z.literal('integer') }), z.object({ type: z.literal('null') })]),
});

const ObjectSchema = z.looseObject({ properties: z.record(z.string(), z.unknown()) });

const withoutTokenQuota = (schema: unknown) => {
  const object = ObjectSchema.safeParse(schema);

  if (!object.success || !IntegerOrNull.safeParse(object.data.properties.monthlyTokenLimit).success)
    return schema;

  return {
    ...object.data,
    properties: Object.fromEntries(
      Object.entries(object.data.properties).filter(([key]) => key !== 'monthlyTokenLimit'),
    ),
  };
};

const describe = (name: string, procedure: AnyContractProcedure): ApiProcedure => {
  const { route } = procedure['~orpc'];
  const method = route.method ?? 'POST';
  const input = jsonSchema(procedure, 'input');
  const [group = ''] = name.split('.');
  const schemas = [input, jsonSchema(procedure, 'output')];

  return {
    name,
    method,
    path: route.path ?? '',
    summary: route.summary ?? '',
    description: route.description ?? '',
    input,
    changes: changesData(method, operationOf(route.spec)),
    ...asksOf(method, operationOf(route.spec)),
    creates: method === 'POST' && route.successStatus === 201,
    denied:
      SIGN_IN_GROUPS.has(group) ||
      carriesCredentials(name === 'agents.create' ? schemas.map(withoutTokenQuota) : schemas),
  };
};

let catalog: Map<string, ApiProcedure> | undefined;

export const apiCatalog = () => {
  catalog ??= new Map(
    Object.entries(coreContract).flatMap(([group, procedures]) =>
      Object.entries(procedures).flatMap(([key, procedure]) =>
        isContractProcedure(procedure) && !isStream(procedure)
          ? [[`${group}.${key}`, describe(`${group}.${key}`, procedure)] as const]
          : [],
      ),
    ),
  );

  return catalog;
};
