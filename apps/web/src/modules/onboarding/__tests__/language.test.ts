// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { stored } from 'erxes-ui';
import { createStore } from 'jotai';
import { z } from 'zod';
import { i18n } from '~/i18n';
import {
  callsTo,
  click,
  heading,
  nameInput,
  pick,
  render,
  reset,
  setUp,
  stepNames,
  text,
  unmount,
} from './onboardingHarness';

vi.mock('~/modules/auth/session', async () => (await import('./sessionStub')).sessionModule);

beforeAll(setUp);

beforeEach(reset);

afterEach(async () => {
  unmount();
  await i18n.changeLanguage('en');
});

const picked = () =>
  [...document.querySelectorAll('fieldset button[lang]')].map((language) => [
    language.textContent,
    language.getAttribute('lang'),
    language.getAttribute('aria-pressed'),
  ]);

const keptLanguage = () =>
  createStore().get(stored({ key: 'erxes:ui:language', schema: z.string(), initial: '' }));

const preview = () => document.querySelector('aside')?.textContent;

describe('the language on the first screen', () => {
  it('is offered in its own name, the current one pressed', async () => {
    await render();

    await vi.waitFor(() => expect(heading()).toBe('Welcome to Acme'));
    expect(picked()).toEqual([
      ['English', 'en', 'true'],
      ['Монгол', 'mn', 'false'],
    ]);
    expect(document.querySelector('main legend')?.textContent).toBe('Language');
  });

  it('turns the whole screen to Mongolian at once and is kept in the browser', async () => {
    await render();
    await click('Монгол');

    await vi.waitFor(() => expect(heading()).toBe('Acme-д тавтай морил'));
    expect(picked()).toEqual([
      ['English', 'en', 'false'],
      ['Монгол', 'mn', 'true'],
    ]);
    expect(stepNames()).toEqual(['Профайл', 'Бизнес', 'Зорилго', 'Баг']);
    expect(preview()).toContain('Нүүр');
    expect(document.documentElement.lang).toBe('mn');
    expect(keptLanguage()).toBe('mn');
  });

  it('keeps the name typed so far, and goes back to English', async () => {
    await render();
    await vi.waitFor(() => expect(nameInput()).not.toBeNull());
    await click('Монгол');
    await vi.waitFor(() => expect(heading()).toBe('Acme-д тавтай морил'));
    expect(nameInput()?.value).toBe('owner');
    await click('English');

    await vi.waitFor(() => expect(heading()).toBe('Welcome to Acme'));
    expect(keptLanguage()).toBe('en');
  });

  it('stays through the rest of onboarding', async () => {
    await render();
    await click('Монгол');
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
