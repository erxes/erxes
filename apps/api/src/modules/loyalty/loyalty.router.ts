import { db } from '@erxes/core-db';
import { audited, recordOf, scoped } from '~/orpc';
import {
  archiveProgram,
  createProgram,
  listPrograms,
  updateProgram,
} from '~/modules/loyalty/programs.service';
import { balances, listEntries } from '~/modules/loyalty/reads.service';
import { adjust, earn, reverse, setTier, spend } from '~/modules/loyalty/writes.service';

export const loyaltyProgramsRouter = {
  list: scoped.loyaltyPrograms.list.handler(({ input }) => listPrograms(db(), input)),
  create: scoped.loyaltyPrograms.create.handler(({ input }) =>
    audited(
      (tx) => createProgram(tx, input),
      (program) => recordOf('loyalty_program', 'created', program.id, program),
    ),
  ),
  update: scoped.loyaltyPrograms.update.handler(({ input: { id, ...changes } }) =>
    audited(
      (tx) => updateProgram(tx, { id, ...changes }),
      (program) => ({ ...recordOf('loyalty_program', 'updated', id, program), metadata: changes }),
    ),
  ),
  archive: scoped.loyaltyPrograms.archive.handler(({ input }) => archiveProgram(db(), input.id)),
};

export const loyaltyRouter = {
  balance: scoped.loyalty.balance.handler(({ input }) => balances(db(), input)),
  entries: scoped.loyalty.entries.handler(({ input }) => listEntries(db(), input)),
  earn: scoped.loyalty.earn.handler(({ input }) => earn(db(), input)),
  spend: scoped.loyalty.spend.handler(({ input }) => spend(db(), input)),
  reverse: scoped.loyalty.reverse.handler(({ input }) => reverse(db(), input)),
  adjust: scoped.loyalty.adjust.handler(({ input }) => adjust(db(), input)),
  setTier: scoped.loyalty.setTier.handler(({ input }) => setTier(db(), input)),
};
