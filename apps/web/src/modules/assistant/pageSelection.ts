import {
  ASSISTANT_SELECTION_TEXT_MAX,
  type AssistantSelection,
  type ChatSection,
} from '@erxes/core-contract';
import { pageOfPath } from './recordPages';

/** A selected part, its picture not uploaded yet. */
export interface Capture {
  selection: Omit<AssistantSelection, 'snapshot'>;
  /** Where it is: the page's address, and the way down to it from `body`. */
  place: Pick<ChatSection, 'path' | 'locator'>;
  image: File;
}

const SNAPSHOT_EDGE = 1600;

const TITLE_MAX = 80;

const clean = (text: string) =>
  text
    .replaceAll(/[ \t ]+/g, ' ')
    .replaceAll(/\n\s*\n\s*/g, '\n\n')
    .trim();

const textOf = (element: Element) =>
  clean(element instanceof HTMLElement ? element.innerText : (element.textContent ?? ''));

/** Shorter lines are initials and icons' letters, not names. */
const NAME_MIN = 3;

/** A part's name: its label, its heading, or its first line long enough to be one. */
export const titleOf = (element: Element, fallback: string) => {
  const heading = element.querySelector('h1, h2, h3, h4, [role="heading"], caption, legend');
  const lines = textOf(element).split('\n');

  const candidates = [
    element.getAttribute('aria-label'),
    heading ? textOf(heading) : null,
    lines.find((line) => line.trim().length >= NAME_MIN) ?? lines[0],
  ];

  return (candidates.find((text) => text?.trim()) ?? fallback).trim().slice(0, TITLE_MAX);
};

/** Each element's position among its parent's children, from `body` down to the part. */
const stepsTo = (element: Element) => {
  const steps: number[] = [];

  for (let at: Element = element; at.parentElement && at !== document.body; at = at.parentElement)
    steps.unshift([...at.parentElement.children].indexOf(at));

  return steps;
};

const snapshotOf = async (element: Element) => {
  const { domToBlob } = await import('modern-screenshot');
  const { width, height } = element.getBoundingClientRect();
  const scale = Math.min(2, window.devicePixelRatio || 1, SNAPSHOT_EDGE / Math.max(width, height));

  const blob = await domToBlob(element, {
    scale,
    type: 'image/png',
    backgroundColor: getComputedStyle(document.body).backgroundColor,
  });

  return new File([blob], 'page-selection.png', { type: 'image/png' });
};

/** Read the page and take the picture before the member browses away. Upload only on Done. */
export const capturePart = async (element: Element, title: string): Promise<Capture> => {
  const { width, height } = element.getBoundingClientRect();

  return {
    selection: {
      id: crypto.randomUUID(),
      title,
      path: pageOfPath(window.location.pathname)?.path ?? '/',
      text: textOf(element).slice(0, ASSISTANT_SELECTION_TEXT_MAX),
      width: Math.max(1, Math.round(width)),
      height: Math.max(1, Math.round(height)),
    },
    place: {
      path: `${window.location.pathname}${window.location.search}`,
      locator: { steps: stepsTo(element), label: title },
    },
    image: await snapshotOf(element),
  };
};
