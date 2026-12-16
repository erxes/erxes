import { z } from 'zod';
import { defineIntegration, digits, field, type Keys } from '@erxes/plugin-sdk/integrations';

// Bank card terminals at a till. Each bank's app runs on the till's computer and drives the
// terminal; the till's page calls it on `localhost`, so core never reaches it. A connection is
// one terminal: core keeps where its app listens and its ids, and the plugins whose tills take
// cards read them (decision 56).

/** Where the bank's app listens on the till's computer: http on localhost. */
const bridgeAddress = () =>
  field(
    'App address',
    z
      .url({ protocol: /^https?$/, hostname: /^(localhost|127\.0\.0\.1)$/ })
      .trim()
      .max(100),
  ).optional();

const terminal = <K extends Keys>(definition: {
  key: string;
  name: string;
  summary: string;
  keys: K;
}) =>
  defineIntegration({
    ...definition,
    category: 'card_terminals',
    countries: ['MN'],
    permission: 'payments.manage',
    // Only the till's computer reaches the terminal: the till checks it before each payment.
    client: (keys: z.output<K>) => keys,
    verify: () => Promise.resolve(),
  });

const khanbankTerminal = terminal({
  key: 'khanbank-terminal',
  name: 'Khan Bank card terminal',
  summary: "Card payments at the till, through Khan Bank's terminal app on the till's computer.",
  keys: z.object({ address: bridgeAddress() }),
});

/**
 * Golomt's app, and State Bank's, which speaks the same: both need the terminal's id and the
 * serial port it is on.
 */
const serialTerminalKeys = () =>
  z.object({
    address: bridgeAddress(),
    terminalId: field('Terminal ID', z.string().trim().min(1).max(40)),
    /** The serial port the terminal is on; the app uses 9 when none is given. */
    devicePort: field('Device port', digits().max(3)).optional(),
  });

const golomtTerminal = terminal({
  key: 'golomt-terminal',
  name: 'Golomt Bank card terminal',
  summary: "Card payments at the till, through Golomt Bank's terminal app on the till's computer.",
  keys: serialTerminalKeys(),
});

const tdbTerminal = terminal({
  key: 'tdb-terminal',
  name: 'TDB card terminal',
  summary: "Card payments at the till, through TDB's terminal app on the till's computer.",
  keys: z.object({ address: bridgeAddress() }),
});

const capitronTerminal = terminal({
  key: 'capitron-terminal',
  name: 'Capitron card terminal',
  summary: "Card payments at the till, through Capitron's terminal app on the till's computer.",
  keys: z.object({ address: bridgeAddress() }),
});

const statebankTerminal = terminal({
  key: 'statebank-terminal',
  name: 'State Bank card terminal',
  summary: "Card payments at the till, through State Bank's terminal app on the till's computer.",
  keys: serialTerminalKeys(),
});

export const TERMINAL_INTEGRATIONS = [
  khanbankTerminal,
  golomtTerminal,
  tdbTerminal,
  capitronTerminal,
  statebankTerminal,
] as const;
