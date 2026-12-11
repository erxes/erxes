// @vitest-environment happy-dom
import type { EbarimtSettings } from '@erxes/core-contract';
import { act, createElement } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { z } from 'zod';
import { mount, unmount } from '../../__tests__/settingsHarness';

const NOW = '2026-12-01T08:00:00.000Z';

const CONFIG = {
  id: 'ebarimt-config-0001',
  name: 'Main shop',
  isDefault: true,
  status: 'active',
  posApiUrl: 'https://posapi.example.test',
  taxpayerUrl: 'https://taxpayer.example.test',
  companyName: 'Acme',
  merchantTin: '37900846788',
  posNo: '',
  districtCode: '3505',
  branchNo: '',
  hasVat: true,
  vatPercent: 10,
  hasCityTax: false,
  cityTaxPercent: 0,
  classificationCode: '',
  pointsAs: 'payment',
  createdAt: NOW,
  updatedAt: NOW,
} satisfies EbarimtSettings;

/** What a save says about points. */
const Saved = z.object({ pointsAs: z.string() });

/** The saves the form made: method, path under /core/v1, and what they said about points. */
const saves: { method: string; path: string; pointsAs: string }[] = [];

beforeAll(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  // Core takes a save and answers the config as saved; anything else isn't here.
  vi.stubGlobal('fetch', async (request: Request) => {
    const path = new URL(request.url).pathname.replace(/^\/core\/v1/, '');

    if (request.method === 'GET') return Response.json({ code: 'NOT_FOUND' }, { status: 404 });

    const { pointsAs } = Saved.parse(await request.json());

    saves.push({ method: request.method, path, pointsAs });

    return Response.json({ ...CONFIG, pointsAs });
  });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  await import('../EbarimtForm');
}, 30_000);

afterEach(() => {
  unmount();
  saves.length = 0;
});

const form = async (saved: EbarimtSettings | null) => {
  const { EbarimtForm } = await import('../EbarimtForm');

  return mount(
    '/settings/integrations/ebarimt',
    'Paid with points',
    createElement(EbarimtForm, { saved }),
  );
};

const button = (name: string) =>
  [...document.querySelectorAll<HTMLElement>('button')].find(
    (element) => element.textContent === name,
  );

const click = async (element: HTMLElement | undefined) => {
  if (!element) throw new Error('Nothing to click');

  await act(async () => element.click());
};

/** Which of the two choices is picked. */
const picked = () =>
  ['As a payment', 'As a discount'].filter(
    (name) => button(name)?.getAttribute('aria-pressed') === 'true',
  );

describe('an eBarimt config’s points', { timeout: 20_000 }, () => {
  it('says what each choice does to VAT, and saves the one picked', async () => {
    await form(CONFIG);

    expect(picked()).toEqual(['As a payment']);
    expect(document.body.textContent).toContain('so VAT is on the whole sale.');

    await click(button('As a discount'));

    expect(document.body.textContent).toContain('so VAT is only on what was paid in money.');

    await click(button('Save changes'));

    await vi.waitFor(() =>
      expect(saves).toEqual([
        { method: 'PUT', path: `/ebarimt/configs/${CONFIG.id}`, pointsAs: 'discount' },
      ]),
    );
  });

  it('starts a new config on payment, the default', async () => {
    await form(null);

    expect(picked()).toEqual(['As a payment']);
  });
});
