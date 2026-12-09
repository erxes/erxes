import { act } from 'react';
import { expect, vi } from 'vite-plus/test';

export const button = (name: string) =>
  [...document.querySelectorAll('button')].find((element) => element.textContent?.trim() === name);

export const click = async (name: string) => {
  await vi.waitFor(() => expect(button(name)).toBeDefined());
  await act(async () => {
    button(name)?.click();
  });
};

export const text = () => document.body.textContent ?? '';

export const planSteps = () =>
  [...document.querySelectorAll('aside ol[aria-label="Plan"]')].map((plan) =>
    [...plan.querySelectorAll('li')].map((step) =>
      step.getAttribute('aria-current') ? `${step.textContent} ←` : step.textContent,
    ),
  );

export const setupOpened = () =>
  vi.waitFor(() => expect(planSteps()).toContainEqual(['Basics ←', 'Your plan']), {
    timeout: 10_000,
  });

const option = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('[role="radio"], [role="checkbox"]')].find(
    (element) =>
      element.textContent?.trim() === name ||
      element.querySelector('.font-medium')?.textContent === name,
  );

export const pick = async (name: string) => {
  await vi.waitFor(() => expect(option(name)?.disabled).toBe(false), { timeout: 10_000 });
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
  await act(async () => {
    option(name)?.click();
  });
};

export const nameInput = () =>
  document.querySelector<HTMLInputElement>('input[autocomplete="name"]');

export const type = async (element: Element | null, value: string) => {
  const prototype =
    element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;

  if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)) {
    throw new Error('no field to type in');
  }

  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

export const submit = async (element: Element | null) => {
  await act(async () => {
    element?.closest('form')?.requestSubmit();
  });
};

export const attach = async (...files: File[]) => {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');

  if (!input) throw new Error('no file input');

  Object.defineProperty(input, 'files', { value: files, configurable: true });
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
};
