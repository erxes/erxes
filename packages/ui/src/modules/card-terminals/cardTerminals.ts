import { z } from 'zod';
import {
  type BankApp,
  type CardTerminalOutcome,
  ecrApp,
  golomtApp,
  khanBankApp,
  reasonOf,
} from './bankApps';

/** Where the bank's app listens on the till's computer; empty: the bank's usual address. */
const AppAddress = z.object({ address: z.string().optional() });

const Terminal = z.discriminatedUnion('key', [
  z.object({ key: z.literal('khanbank-terminal'), settings: AppAddress }),
  z.object({
    key: z.literal('golomt-terminal'),
    settings: AppAddress.extend({
      terminalId: z.string().min(1, 'A Golomt terminal has its terminal ID'),
      devicePort: z.string().optional(),
    }),
  }),
  z.object({ key: z.literal('tdb-terminal'), settings: AppAddress }),
  z.object({ key: z.literal('capitron-terminal'), settings: AppAddress }),
]);

/**
 * A card terminal as core's `integrations.usable` lists it. Its key is the integration's, and its
 * settings say where the bank's app listens and, for Golomt, the terminal id and port (decision
 * 56).
 */
export interface CardTerminal {
  key: z.infer<typeof Terminal>['key'];
  settings: Readonly<Record<string, unknown>>;
}

/** Digits only, since Khan Bank's app refuses any sign; old POS sent it 12. */
const Reference = z.string().regex(/^\d{1,12}$/, 'A card terminal reference is 1 to 12 digits');

const Sale = z.object({
  /** In the currency's smallest unit, as payments keep it: ₮1,500 is 150000. */
  amount: z.int().positive('A card sale charges more than nothing'),
  currency: z.string().refine((currency) => currency === 'MNT', 'Card terminals take tögrög'),
  /** Names the sale to the bank: its terminal report shows it. */
  reference: Reference,
});

/** A sale a till charges on its card terminal. In tögrög, with a reference of 1 to 12 digits. */
export type CardSale = z.input<typeof Sale>;

const appOf = (terminal: CardTerminal): BankApp => {
  const parsed = Terminal.parse(terminal);

  switch (parsed.key) {
    case 'khanbank-terminal':
      return khanBankApp(parsed.settings.address);
    case 'golomt-terminal':
      return golomtApp(
        parsed.settings.address,
        parsed.settings.terminalId,
        parsed.settings.devicePort,
      );
    case 'tdb-terminal':
    case 'capitron-terminal':
      return ecrApp(parsed.settings.address);
  }
};

/** Sends to an app that answers, and to no other: what failed after sending is unknown. */
const sendTo = async (
  app: BankApp,
  request: () => Promise<CardTerminalOutcome>,
): Promise<CardTerminalOutcome> => {
  const down = await app.check();

  if (down !== null) return { status: 'unreachable', reason: down };

  try {
    return await request();
  } catch (error) {
    return { status: 'unknown', reason: reasonOf(error) };
  }
};

/**
 * Charges a sale on the card terminal beside the till. It checks the bank's app on this computer
 * answers, sends it the sale and waits while the card is on the terminal, up to 10 minutes. It
 * throws only for a terminal or a sale no terminal takes, before calling the app.
 */
export const chargeCard = async (terminal: CardTerminal, sale: CardSale) => {
  const app = appOf(terminal);
  const { amount, reference } = Sale.parse(sale);

  return sendTo(app, async () => app.charge(amount, reference));
};

/**
 * Settles the card terminal (нэгтгэл): the bank closes its batch of cards. `reference`, 1 to 12
 * digits, names the settlement to Khan Bank's app; the other banks' apps take none.
 */
export const settleCardTerminal = async (terminal: CardTerminal, reference: string) => {
  const app = appOf(terminal);
  const named = Reference.parse(reference);

  return sendTo(app, async () => app.settle(named));
};
