import {
  ASSISTANT_PAGE_CONTROLS_MAX,
  ASSISTANT_PAGE_FIELDS_MAX,
  type AssistantPage,
  type AssistantPageAction,
  type AssistantTourStep,
} from '@erxes/core-contract';
import { mountedForms } from 'erxes-ui';

const PANEL = '#assistant-panel';

export const TOUR_CARD_ID = 'guided-tour';

const OURS = `${PANEL}, #${TOUR_CARD_ID}`;

const PRESSABLE =
  'button, a[href], input, select, textarea, summary, [role="button"], [role="link"], [role="menuitem"], [role="tab"], [role="option"], [role="checkbox"], [role="radio"], [role="switch"]';

const FOCUSABLE = '[tabindex]:not([tabindex^="-"])';

const FULL_SCREEN_PANEL = '(max-width: 767px)';

const LABEL_MAX = 100;

const CONTROLS = 'button, a[href], [role="tab"], [role="menuitem"], h1, h2, h3';

const onPage = (element: Element) =>
  element.isConnected && !element.closest(OURS) && element.getClientRects().length > 0;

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

type MountedForm = ReturnType<typeof mountedForms>[number];

const nameOf = (element: Element) =>
  element.getAttribute('data-field') ?? element.getAttribute('name') ?? '';

const ownerOf = (element: Element, forms: MountedForm[]) => {
  const name = nameOf(element);
  const owner = forms.find((form) => form.getValues(name) !== undefined);

  return owner ?? (element.hasAttribute('data-field') ? forms[0] : undefined);
};

/** The fields of mounted forms that are on the page now, in page order. */
const shownFields = () => {
  const forms = mountedForms();
  const seen = new Set<string>();

  return [...document.querySelectorAll('[data-field], [name]')].flatMap((element) => {
    const name = nameOf(element);
    const form = name && !seen.has(name) ? ownerOf(element, forms) : undefined;

    if (!form || !onPage(element)) return [];

    seen.add(name);

    const fill = (value: unknown) =>
      form.setValue(name, value, { shouldDirty: true, shouldTouch: true, shouldValidate: true });

    return [{ name, element, fill }];
  });
};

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

type PageTarget = Pick<AssistantTourStep, 'row' | 'label'>;

export const targetName = ({ row, label }: PageTarget) => label ?? row ?? '';

/** The element a step names on the page shown now: a table row or a control. */
export const targetOf = ({ row, label }: PageTarget) => {
  if (row) {
    const found = document.querySelector(`[data-record-id="${CSS.escape(row)}"]`);

    return found && onPage(found) ? found : undefined;
  }

  return label ? byLabel(label) : undefined;
};

export const isPressable = (element: Element) =>
  element.closest(PRESSABLE) !== null || element.matches(FOCUSABLE);

export const underPanel = (element: Element | null) => {
  const panel = document.querySelector(PANEL);

  if (!panel?.getClientRects().length) return false;

  if (window.matchMedia(FULL_SCREEN_PANEL).matches) return true;

  if (!element) return false;

  const over = panel.getBoundingClientRect();
  const { top, right, bottom, left } = element.getBoundingClientRect();

  return over.left < right && left < over.right && over.top < bottom && top < over.bottom;
};

export type Values = NonNullable<AssistantPageAction['values']>;

export interface Target {
  name: string;
  element: Element;
}

/** Fills the form fields on the page shown now; names no field takes are missing. */
export const fillPage = (values: Values) => {
  const fields = shownFields();
  const entries = Object.entries(values);
  const fieldOf = (name: string) => fields.find((item) => item.name === name);

  const found = entries.flatMap(([name, value]) => {
    const field = fieldOf(name);

    return field ? [{ field, value }] : [];
  });

  found.forEach(({ field, value }) => field.fill(value));

  return {
    targets: found.map(({ field }): Target => ({ name: field.name, element: field.element })),
    missing: entries.flatMap(([name]) => (fieldOf(name) ? [] : [name])),
  };
};

export const canFill = (values: Values) =>
  Object.keys(values).every((name) => shownFields().some((field) => field.name === name));

export interface TourStep extends AssistantTourStep {
  path: string;
  advance: NonNullable<AssistantTourStep['advance']>;
}

/** A tour's steps with their pages; a point is a tour of one step. */
export const stepsOf = (action: AssistantPageAction): TourStep[] => {
  if (action.kind === 'point') {
    return [{ ...action, path: action.path, advance: 'click' }];
  }

  let path = action.path;

  return (action.steps ?? []).map((step) => {
    path = step.path ?? path;

    return { ...step, path, advance: step.advance ?? 'next' };
  });
};

const trimmed = (path: string) => (path.length > 1 ? path.replace(/\/+$/, '') : path);

export const isPath = (path: string, pathname: string) => trimmed(path) === trimmed(pathname);

export const isOnPath = (action: AssistantPageAction, pathname: string) =>
  isPath(action.path, pathname);
