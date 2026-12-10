// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { stored } from 'erxes-ui';
import { createStore } from 'jotai';
import { z } from 'zod';
import { i18n } from '~/i18n';
import {
  button,
  callsTo,
  cards,
  checked,
  click,
  heading,
  nameInput,
  pick,
  pressEnterOn,
  render,
  reset,
  settle,
  setUp,
  stepNames,
  submit,
  text,
  toProfile,
  type,
  unmount,
} from './onboardingHarness';

vi.mock('~/modules/auth/session', async () => (await import('./sessionStub')).sessionModule);

beforeAll(setUp);

beforeEach(reset);

afterEach(async () => {
  unmount();
  await i18n.changeLanguage('en');
});

const keptLanguage = () =>
  createStore().get(stored({ key: 'erxes:ui:language', schema: z.string(), initial: '' }));

const preview = () => document.querySelector('aside')?.textContent;

const toMongolian = async () => {
  await pick('Монгол');
  await vi.waitFor(() => expect(heading()).toBe('Хэлээ сонгоно уу'));
};

describe('the language screen', () => {
  it('offers each language in its own name, the current one picked', async () => {
    await render();

    await vi.waitFor(() => expect(heading()).toBe('Choose your language'));
    expect(cards()).toEqual(['English', 'Монгол']);
    expect(
      [...document.querySelectorAll('[role="radio"]')].map((card) => card.getAttribute('lang')),
    ).toEqual(['en', 'mn']);
    expect(checked('English')).toBe(true);
    expect(checked('Монгол')).toBe(false);
    expect(button('Back')).toBeUndefined();
  });

  it('turns the whole screen to Mongolian at once and is kept in the browser', async () => {
    await render();
    await toMongolian();

    expect(checked('English')).toBe(false);
    expect(checked('Монгол')).toBe(true);
    expect(stepNames()).toEqual(['Хэл', 'Профайл', 'Бизнес', 'Зорилго', 'Баг']);
    expect(preview()).toContain('Нүүр');
    expect(button('Үргэлжлүүлэх')).toBeDefined();
    expect(button('Ажлын орчин руу шууд орох')).toBeDefined();
    expect(document.documentElement.lang).toBe('mn');
    expect(keptLanguage()).toBe('mn');
  });

  it('goes back to English as easily', async () => {
    await render();
    await toMongolian();
    await pick('English');

    await vi.waitFor(() => expect(heading()).toBe('Choose your language'));
    expect(keptLanguage()).toBe('en');
  });

  it('moves on with Enter on the picked card, and not from a card that is not picked', async () => {
    await render();
    await vi.waitFor(() => expect(heading()).toBe('Choose your language'));
    await pressEnterOn('Монгол');
    await settle();
    expect(heading()).toBe('Choose your language');

    await pressEnterOn('English');
    await vi.waitFor(() => expect(heading()).toBe('Welcome to Acme'));
  });

  it('moves on when the form is submitted', async () => {
    await render();
    await vi.waitFor(() => expect(heading()).toBe('Choose your language'));
    await submit(document.querySelector('[role="radio"]'));

    await vi.waitFor(() => expect(heading()).toBe('Welcome to Acme'));
  });

  it('is reached from the profile with Back, keeping the name typed so far', async () => {
    await render();
    await toProfile();
    await type(nameInput(), 'Nomin Bat');
    await click('Back');

    await vi.waitFor(() => expect(heading()).toBe('Choose your language'));
    await toMongolian();
    await click('Үргэлжлүүлэх');

    await vi.waitFor(() => expect(heading()).toBe('Acme-д тавтай морил'));
    expect(nameInput()?.value).toBe('Nomin Bat');
    expect(callsTo('/users/u1')).toEqual([]);
  });

  it('stays through the rest of onboarding', async () => {
    await render();
    await toMongolian();
    await click('Үргэлжлүүлэх');
    await vi.waitFor(() => expect(heading()).toBe('Acme-д тавтай морил'));
    await click('Үргэлжлүүлэх');
    await vi.waitFor(() => expect(heading()).toBe('Acme ямар бизнес вэ?'));
    await pick('Үйлчилгээ');
    await click('Үргэлжлүүлэх');

    await vi.waitFor(() => expect(heading()).toBe('Юунаас эхлэх вэ?'));
    expect(text()).toContain('Excel, CSV файлаас');
    expect(callsTo('/assistant/memories')).toEqual([
      { key: 'business_profile', content: 'Үйлчилгээ' },
    ]);
  });
});
