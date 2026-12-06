// @vitest-environment happy-dom
import { createElement } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { useSessionQuery } from '~/modules/auth/session';
import { PasswordSection } from '../components/PasswordSection';
import { click, render, reset, setUp, state, text, type, unmount } from './onboardingHarness';

beforeAll(setUp);

beforeEach(reset);

afterEach(unmount);

const Gate = () => {
  const session = useSessionQuery();

  if (session.isError) return 'Session error';

  if (!session.data) return null;

  if (session.data.hasPassword) return 'Workspace';

  return createElement(PasswordSection, { onContinue: () => undefined });
};

const passwordFields = () => document.querySelectorAll('input[type="password"]');

describe('setting the first password', () => {
  it('moves on when the password is saved even if the session reload fails', async () => {
    await render(createElement(Gate));

    await vi.waitFor(() => expect(passwordFields()).toHaveLength(2));
    state.failing.add('/core/v1/auth/me');

    await type(passwordFields()[0] ?? null, 'Secret123');
    await type(passwordFields()[1] ?? null, 'Secret123');
    await click('Continue');

    await vi.waitFor(() => expect(text()).toBe('Workspace'));
  });
});
