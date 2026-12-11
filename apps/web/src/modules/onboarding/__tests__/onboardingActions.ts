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

export const heading = () => document.querySelector('h1')?.textContent;

export const stepLabel = () =>
  document.querySelector('header ol')?.getAttribute('aria-label') ?? null;

const option = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('[role="radio"], [role="checkbox"]')].find(
    (element) =>
      element.textContent?.trim() === name ||
      element.querySelector('.font-medium')?.textContent === name,
  );

export const checked = (name: string) => option(name)?.getAttribute('aria-checked') === 'true';

export const pick = async (name: string) => {
  await vi.waitFor(() => expect(option(name)?.disabled).toBe(false), { timeout: 10_000 });
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
  await act(async () => {
    option(name)?.click();
  });
};

export const answer = async (name: string) => {
  await pick(name);
  await vi.waitFor(() => expect(checked(name)).toBe(true));
  await click('Continue');
};

export const pressEnterOn = async (name: string) => {
  await act(async () => {
    option(name)?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  });
};

export const stepNames = () =>
  [...document.querySelectorAll('header ol li')].map((step) => step.textContent);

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

export const cards = () =>
  [...document.querySelectorAll('[role="radio"]')].map((card) =>
    [...card.querySelectorAll('.font-medium, .text-xs')].map((part) => part.textContent).join(': '),
  );

export const toProfile = async () => {
  await vi.waitFor(() => expect(heading()).toBe('Choose your language'));
  await click('Continue');
  await vi.waitFor(() => expect(heading()).toBe('Welcome to Acme'));
};

export const toGoal = async (who = 'Store') => {
  await toProfile();
  await click('Continue');
  await answer(who);
  await vi.waitFor(() => expect(heading()).toBe('What do you want to do first?'));
};
