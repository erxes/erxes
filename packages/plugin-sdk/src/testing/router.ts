import { coreContract } from '@erxes/core-contract';
import { implement, ORPCError, ValidationError } from '@orpc/server';
import { type DoubleCaller, type DoubleContext, fail, type Ledger } from './ledger';
import { archiveProgram, createProgram, updateProgram } from './programs';
import { balances, listEntries, listPrograms } from './reads';
import { adjust, earn, reverse, setTier, spend } from './writes';

// The two namespaces on oRPC's `implement()` over the real contract: input, output and errors
// are the contract's own, so a plugin's client gets what core's would give it.

const contract = {
  loyalty: coreContract.loyalty,
  loyaltyPrograms: coreContract.loyaltyPrograms,
};

type Procedure =
  | `loyalty.${keyof typeof contract.loyalty}`
  | `loyaltyPrograms.${keyof typeof contract.loyaltyPrograms}`;

/** Who may call each procedure, as core's access map says. */
const POLICIES: Record<Procedure, { member?: string; plugin?: string }> = {
  'loyaltyPrograms.list': { member: 'loyalty.view', plugin: 'loyalty:read' },
  'loyaltyPrograms.create': { member: 'loyalty.manage' },
  'loyaltyPrograms.update': { member: 'loyalty.manage' },
  'loyaltyPrograms.archive': { member: 'loyalty.manage' },
  'loyalty.balance': { member: 'loyalty.view', plugin: 'loyalty:read' },
  'loyalty.entries': { member: 'loyalty.view', plugin: 'loyalty:read' },
  'loyalty.earn': { plugin: 'loyalty:write' },
  'loyalty.spend': { plugin: 'loyalty:write' },
  'loyalty.reverse': { plugin: 'loyalty:write' },
  'loyalty.adjust': { member: 'loyalty.adjust' },
  'loyalty.setTier': { member: 'loyalty.adjust', plugin: 'loyalty:write' },
};

const isProcedure = (path: string): path is Procedure => path in POLICIES;

/** Core's refusals for a caller the procedure's policy doesn't let in. */
const checkAccess = (path: string, caller: DoubleCaller) => {
  const policy = isProcedure(path) ? POLICIES[path] : {};

  if (caller.type === 'member') {
    if (!policy.member) throw fail('PLUGIN_ONLY', 'Only plugins can do this');

    if (!caller.permissions.includes(policy.member)) {
      throw fail('NOT_ALLOWED', "Your role doesn't allow this", { permission: policy.member });
    }

    return;
  }

  if (!policy.plugin) throw fail('MEMBERS_ONLY', 'Plugins cannot do this');

  if (!caller.scopes.includes(policy.plugin)) {
    throw fail(
      'SCOPE_REQUIRED',
      `This needs the ${policy.plugin} scope, which this installation hasn't granted`,
    );
  }
};

/** The double's router over `ledger`. */
export const loyaltyRouter = (ledger: Ledger) => {
  const os = implement(contract)
    .$context<DoubleContext>()
    .use(({ context, path, next }) => {
      checkAccess(path.join('.'), context.caller);

      return next();
    });

  return os.router({
    loyalty: {
      balance: os.loyalty.balance.handler(({ context, input }) => balances(ledger, context, input)),
      entries: os.loyalty.entries.handler(({ context, input }) =>
        listEntries(ledger, context, input),
      ),
      earn: os.loyalty.earn.handler(({ context, input }) => earn(ledger, context, input)),
      spend: os.loyalty.spend.handler(({ context, input }) => spend(ledger, context, input)),
      reverse: os.loyalty.reverse.handler(({ context, input }) => reverse(ledger, context, input)),
      adjust: os.loyalty.adjust.handler(({ context, input }) => adjust(ledger, context, input)),
      setTier: os.loyalty.setTier.handler(({ context, input }) => setTier(ledger, context, input)),
    },
    loyaltyPrograms: {
      list: os.loyaltyPrograms.list.handler(({ context, input }) =>
        listPrograms(ledger, context, input),
      ),
      create: os.loyaltyPrograms.create.handler(({ context, input }) =>
        createProgram(ledger, context, input),
      ),
      update: os.loyaltyPrograms.update.handler(({ context, input }) =>
        updateProgram(ledger, context, input),
      ),
      archive: os.loyaltyPrograms.archive.handler(({ context, input }) =>
        archiveProgram(ledger, context, input),
      ),
    },
  });
};

/**
 * For `onError`: input the contract refuses is 400 INVALID_INPUT with its issues, path by path,
 * as core answers it (`rpc.ts`).
 */
export const asInvalidInput = (error: unknown) => {
  if (error instanceof ORPCError && error.cause instanceof ValidationError) {
    throw fail('INVALID_INPUT', 'The request is not valid', {
      issues: error.cause.issues.map((issue) => ({
        path: (issue.path ?? []).flatMap((segment) => {
          const key = typeof segment === 'object' ? segment.key : segment;

          return typeof key === 'symbol' ? [] : [key];
        }),
        message: issue.message,
      })),
    });
  }
};
