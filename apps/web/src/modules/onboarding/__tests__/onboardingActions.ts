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

export const readinessRows = () =>
  [...document.querySelectorAll('li[data-done]')].map((row) =>
    [...row.children]
      .filter((child) => !child.classList.contains('sr-only'))
      .map((child) => child.textContent)
      .join(''),
  );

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

export const replyInput = () =>
  document.querySelector<HTMLInputElement>('input[placeholder="Add a note or drop files…"]');

export const attach = async (...files: File[]) => {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');

  if (!input) throw new Error('no file input');

  Object.defineProperty(input, 'files', { value: files, configurable: true });
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
};
