import { AutomationEmailDocument } from '@erxes/core-contract';
import type { Db } from '@erxes/core-db';
import { orgTimezone } from '~/lib/orgTime';
import { renderDocument } from '~/modules/email/document';
import { appLink } from '~/modules/email/email';
import { coreAction } from './actions/catalog';
import { checked } from './actions/context';
import { findPluginAction } from './actions/plugin';
import { valueAt } from './conditions';
import { fillDocument, isDocument, placeholdersIn } from './emailDocument';
import { repeatRows } from './emailRows';
import { loadReferences } from './references';
import type { RunContext } from './runs';
import { expressionText, render, renderText } from './templates';

const displayFieldKeys = async (tx: Db, action?: string) => {
  const fields = action
    ? (coreAction(action)?.fields ?? (await findPluginAction(tx, action))?.action.fields)
    : undefined;

  return new Set(
    fields
      ?.filter(
        (field) => (field.type === 'email_body' || field.displayText === true) && !field.sameTypeAs,
      )
      .map((field) => field.key) ?? [],
  );
};

const splitInput = (action: string, input: Record<string, unknown>) => {
  const key = coreAction(action)?.fields.find((field) => field.type === 'email_body')?.key;

  if (key === undefined || !isDocument(input[key])) return { key: null, plain: input };

  const { [key]: document, ...plain } = input;

  return { key, document, plain };
};

export const inputPlaceholders = (action: string, input: Record<string, unknown>) => {
  const { plain, document } = splitInput(action, input);
  const parsed = AutomationEmailDocument.safeParse(document);

  return [plain, ...(parsed.success ? placeholdersIn(parsed.data) : [])];
};

const fillPlain = (
  plain: Record<string, unknown>,
  context: RunContext,
  timeZone: string,
  textKeys: ReadonlySet<string> = new Set(),
  escapeFor?: (input: Record<string, unknown>) => ((formatted: string) => string) | undefined,
) => {
  const renderedNonText = Object.fromEntries(
    Object.entries(plain)
      .filter(([key, value]) => !(typeof value === 'string' && textKeys.has(key)))
      .map(([key, value]) => [key, render(value, context, timeZone)]),
  );

  const escapeMoney = escapeFor?.(renderedNonText);

  return Object.fromEntries(
    Object.entries(plain).map(([key, value]) => [
      key,
      typeof value === 'string' && textKeys.has(key)
        ? renderText(value, context, timeZone, { escapeMoney })
        : renderedNonText[key],
    ]),
  );
};

/** An action step's input with its placeholders filled from the run's context. */
export const renderInput = async (
  tx: Db,
  input: Record<string, unknown>,
  context: RunContext,
  action?: string,
) =>
  fillPlain(
    input,
    { ...context, refs: await loadReferences(tx, input, context) },
    await orgTimezone(tx),
    await displayFieldKeys(tx, action),
    action ? coreAction(action)?.escapeMoney : undefined,
  );

export const renderActionInput = async (
  tx: Db,
  step: { action: string; input: Record<string, unknown> },
  context: RunContext,
) => {
  const { key, document, plain } = splitInput(step.action, step.input);

  if (key === null)
    return { input: await renderInput(tx, plain, context, step.action), html: null };

  const textKeys = await displayFieldKeys(tx, step.action);

  const parsed = repeatRows(checked(AutomationEmailDocument, document), (list) => {
    const items = valueAt(context, list);

    return Array.isArray(items) ? items.length : 0;
  });

  const timeZone = await orgTimezone(tx);

  const filled = {
    ...context,
    refs: await loadReferences(tx, [plain, ...placeholdersIn(parsed)], context),
  };

  const { html, body } = await renderDocument(
    fillDocument(
      parsed,
      (expression, fallback, kind) =>
        expressionText(expression, filled, timeZone, { formatMoney: kind === 'text' }).trim() ||
        fallback,
    ),
    await appLink(tx, ''),
    ({ fallback }) => fallback ?? '',
  );

  return {
    input: {
      ...fillPlain(plain, filled, timeZone, textKeys, coreAction(step.action)?.escapeMoney),
      [key]: body,
    },
    html,
  };
};
