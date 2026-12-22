// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { i18n } from '~/i18n';
import {
  button,
  callsTo,
  click,
  heading,
  nameInput,
  pick,
  remember,
  render,
  reset,
  setUp,
  stepLabel,
  stepNames,
  text,
  type,
  unmount,
} from './onboardingHarness';
import { stubbed } from './sessionStub';

vi.mock('~/modules/auth/session', async () => (await import('./sessionStub')).sessionModule);

beforeAll(setUp);

beforeEach(() => {
  reset();
  stubbed.hasPassword = false;
});

afterEach(async () => {
  stubbed.hasPassword = true;
  unmount();
  await i18n.changeLanguage('en');
});

const passwordFields = () => document.querySelectorAll('input[type="password"]');

const savePassword = async (password = 'Secret123') => {
  await vi.waitFor(() => expect(heading()).toBe('Set your password'));
  await type(passwordFields()[0] ?? null, password);
  await type(passwordFields()[1] ?? null, password);
  await click('Continue');
};

describe('a SaaS owner arriving without a password', () => {
  it('picks the language, sets a password before Skip appears, then fills the profile', async () => {
    await render();

    await vi.waitFor(() => expect(heading()).toBe('Choose your language'));
    expect(nameInput()).toBeNull();
    expect(stepLabel()).toBe('Step 1 of 6');
    expect(stepNames()).toEqual(['Language', 'Password', 'Profile', 'Business', 'Goal', 'Team']);
    expect(button('Skip to workspace')).toBeUndefined();
    expect(button('Back')).toBeUndefined();

    await click('Continue');
    await vi.waitFor(() => expect(heading()).toBe('Set your password'));
    expect(stepLabel()).toBe('Step 2 of 6');
    expect(button('Skip to workspace')).toBeUndefined();
    expect(passwordFields()).toHaveLength(2);

    await click('Back');
    await vi.waitFor(() => expect(heading()).toBe('Choose your language'));

    await click('Continue');
    await savePassword();

    await vi.waitFor(() => expect(heading()).toBe('Welcome to Acme'));
    expect(callsTo('/auth/password')).toEqual([{ newPassword: 'Secret123' }]);
    expect(document.querySelector('input[type="password"]')).toBeNull();
    expect(text()).not.toContain('Username');
    expect(nameInput()?.value).toBe('owner');
    expect(document.querySelectorAll('[aria-pressed]')).toHaveLength(3);
    expect(stepLabel()).toBe('Step 3 of 6');
    expect(stepNames()).toEqual(['Language', 'Password', 'Profile', 'Business', 'Goal', 'Team']);
    expect(button('Skip to workspace')).toBeDefined();

    await click('Back');
    await vi.waitFor(() => expect(heading()).toBe('Choose your language'));
    await click('Continue');
    await vi.waitFor(() => expect(heading()).toBe('Welcome to Acme'));
  });

  it('asks for a password before resuming a saved step', async () => {
    remember('o1:u1', 'goal');
    await render();

    await vi.waitFor(() => expect(heading()).toBe('Set your password'));
    expect(stepLabel()).toBe('Step 2 of 6');
    expect(button('Skip to workspace')).toBeUndefined();

    await savePassword();

    await vi.waitFor(() => expect(heading()).toBe('What do you want to do first?'));
    expect(stepLabel()).toBe('Step 5 of 6');
    expect(button('Skip to workspace')).toBeDefined();
  });

  it('shows the password step in Mongolian after switching language', async () => {
    await render();
    await vi.waitFor(() => expect(heading()).toBe('Choose your language'));
    await pick('Монгол');

    await vi.waitFor(() => expect(heading()).toBe('Хэлээ сонгоно уу'));
    expect(stepNames()).toEqual(['Хэл', 'Нууц үг', 'Профайл', 'Бизнес', 'Зорилго', 'Баг']);
    expect(button('Ажлын орчин руу шууд орох')).toBeUndefined();

    await click('Үргэлжлүүлэх');
    await vi.waitFor(() => expect(heading()).toBe('Нууц үгээ тохируулах'));
  });
});
