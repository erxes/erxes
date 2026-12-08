import {
  ASSISTANT_PAGE_CONTROLS_MAX,
  ASSISTANT_PAGE_FIELDS_MAX,
  type AssistantPage,
  type AssistantPageAction,
} from '@erxes/core-contract';
import { fillableFields } from 'erxes-ui';

const PANEL = '#assistant-panel';

const LABEL_MAX = 100;

const CONTROLS = 'button, a[href], [role="tab"], [role="menuitem"], h1, h2, h3';

const onPage = (element: Element) =>
  element.isConnected && !element.closest(PANEL) && element.getClientRects().length > 0;

const labelText = (text: string | null | undefined) =>
  text?.split('\n')[0]?.replaceAll(/\s+/g, ' ').trim().slice(0, LABEL_MAX) ?? '';

const fieldLabel = (element: Element) =>
  labelText(
    (element.id
      ? document.querySelector<HTMLElement>(`label[for="${CSS.escape(element.id)}"]`)?.innerText
      : undefined) ??
      element.getAttribute('aria-label') ??
      element.getAttribute('placeholder'),
  ) || undefined;

const controlLabel = (element: Element) =>
  labelText(
    element.getAttribute('aria-label') ??
      (element instanceof HTMLElement ? element.innerText : element.textContent),
  );

const shownFields = () => fillableFields().filter(({ element }) => onPage(element));

const shownControls = () =>
  [...document.querySelectorAll(CONTROLS)]
    .filter((element) => onPage(element) && !element.closest('[data-record-id]'))
    .flatMap((element) => {
      const label = controlLabel(element);

      return label.length > 1 ? [{ element, label }] : [];
    });

/** What the page offers the assistant: its form fields and its buttons, tabs and links. */
export const withPageMap = (page: AssistantPage): AssistantPage => {
  const fields = shownFields()
    .map(({ name, element }) => ({ name, label: fieldLabel(element) }))
    .slice(0, ASSISTANT_PAGE_FIELDS_MAX);

  const controls = [...new Set(shownControls().map(({ label }) => label))].slice(
    0,
    ASSISTANT_PAGE_CONTROLS_MAX,
  );

  return {
    ...page,
    ...(fields.length ? { fields } : {}),
    ...(controls.length ? { controls } : {}),
  };
};

const byLabel = (label: string) => {
  const wanted = label.toLowerCase();
  const controls = shownControls();

  return (
    controls.find((control) => control.label.toLowerCase() === wanted) ??
    controls.find((control) => control.label.toLowerCase().includes(wanted))
  )?.element;
};

const pointed = ({ field, row, label }: AssistantPageAction) => {
  if (field) return shownFields().find(({ name }) => name === field)?.element;

  if (row) {
    const found = document.querySelector(`[data-record-id="${CSS.escape(row)}"]`);

    return found && onPage(found) ? found : undefined;
  }

  return label ? byLabel(label) : undefined;
};

export interface Target {
  name: string;
  element: Element;
}

export interface Ran {
  targets: Target[];
  missing: string[];
}

/** Points at, or fills, what the action names on the page shown now. */
export const runOnPage = (action: AssistantPageAction): Ran => {
  if (action.kind === 'point') {
    const name = action.field ?? action.row ?? action.label ?? '';
    const element = pointed(action);

    return element
      ? { targets: [{ name, element }], missing: [] }
      : { targets: [], missing: [name] };
  }

  if (action.kind === 'open') return { targets: [], missing: [] };

  const fields = shownFields();
  const entries = Object.entries(action.values ?? {});
  const fieldOf = (name: string) => fields.find((item) => item.name === name);

  const found = entries.flatMap(([name, value]) => {
    const field = fieldOf(name);

    return field ? [{ field, value }] : [];
  });

  found.forEach(({ field, value }) => field.fill(value));

  return {
    targets: found.map(({ field }) => ({ name: field.name, element: field.element })),
    missing: entries.flatMap(([name]) => (fieldOf(name) ? [] : [name])),
  };
};

/** Whether a target the action names is on the page yet. */
export const isReady = (action: AssistantPageAction) =>
  action.kind === 'point'
    ? Boolean(pointed(action))
    : action.kind === 'open' ||
      Object.keys(action.values ?? {}).every((name) =>
        shownFields().some((field) => field.name === name),
      );

const trimmed = (path: string) => (path.length > 1 ? path.replace(/\/+$/, '') : path);

export const isOnPath = (action: AssistantPageAction, pathname: string) =>
  trimmed(action.path) === trimmed(pathname);
