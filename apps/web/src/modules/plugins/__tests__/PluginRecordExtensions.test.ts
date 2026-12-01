// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  RecordCardExtensions,
  RecordExtensions,
  setDraftExtensions,
  setRecordCardExtensions,
  setRecordExtensions,
  type TDraftExtensionProps,
  type TRecordContactsChange,
  type TRecordExtensionProps,
  type TRecordSlotProps,
  useDraftExtensions,
} from 'erxes-ui';
import { act, createElement, type ReactNode, useImperativeHandle } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';

const Icon = () => null;

/** What the sections saved, in order. */
const saved: string[] = [];

const DetailsSection = ({ contentType, contentId, contacts }: TRecordExtensionProps) =>
  createElement(
    'p',
    null,
    `details of ${contentType} ${contentId}`,
    contacts &&
      createElement(
        'button',
        { type: 'button', onClick: () => contacts.onChange?.({ customerId: 'cu2' }) },
        `for ${String(contacts.customerId)}`,
      ),
  );

const DetailsCard = ({ contentId }: TRecordSlotProps) =>
  createElement('p', null, `line of ${contentId}`);

const DetailsNew = ({ defaults, contacts, ref }: TDraftExtensionProps) => {
  useImperativeHandle(
    ref,
    () => ({
      save: async (contentId: string) => {
        saved.push(`item ${String(defaults.itemId)} on ${contentId}`);
      },
    }),
    [defaults],
  );

  return createElement(
    'p',
    null,
    `item ${String(defaults.itemId)}`,
    contacts && ` for ${String(contacts.customerId)}`,
  );
};

const Broken = () => {
  throw new Error('section exploded');
};

const FailingNew = ({ ref }: TDraftExtensionProps) => {
  useImperativeHandle(ref, () => ({
    save: async () => {
      throw new Error('save refused');
    },
  }));

  return createElement('p', null, 'failing section');
};

// A section with nothing to draw for this record.
const Nothing = () => null;

// The `./config` each plugin remote exposes.
const CONFIGS: Record<string, unknown> = {
  'alpha_ui/config': {
    name: 'Alpha',
    path: 'alpha',
    recordExtensions: [
      {
        name: 'details',
        title: 'Details',
        icon: Icon,
        hosts: ['host:record'],
        Detail: DetailsSection,
        New: DetailsNew,
        Card: DetailsCard,
      },
      { name: 'empty', title: 'Empty', icon: Icon, hosts: ['host:record'], Detail: Nothing },
      {
        name: 'elsewhere',
        title: 'Elsewhere',
        icon: Icon,
        hosts: ['other:record'],
        Detail: DetailsSection,
      },
    ],
  },
  'beta_ui/config': {
    name: 'Beta',
    path: 'beta',
    recordExtensions: [
      {
        name: 'broken',
        title: 'Broken',
        icon: Icon,
        hosts: ['host:record'],
        Detail: Broken,
        Card: Broken,
      },
      { name: 'failing', title: 'Failing', icon: Icon, hosts: ['host:record'], New: FailingNew },
    ],
  },
  'gamma_ui/config': {
    name: 'Gamma',
    path: 'xy',
    checkAccess: async () => false,
    recordExtensions: [
      {
        name: 'hidden',
        title: 'Hidden',
        icon: Icon,
        hosts: ['host:record'],
        Detail: DetailsSection,
        Card: DetailsCard,
      },
    ],
  },
};

vi.mock('@module-federation/enhanced/runtime', () => ({
  registerRemotes: () => undefined,
  loadRemote: async (id: string) => ({ CONFIG: CONFIGS[id] }),
}));

let root: Root | undefined;

beforeAll(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubEnv(
    'PUBLIC_PLUGINS',
    ['alpha_ui', 'beta_ui', 'gamma_ui']
      .map((name) => `${name}@http://plugins.test/${name}.js`)
      .join(),
  );
  // No core here: the registry fails and the local plugins still load.
  vi.stubGlobal('fetch', async () => Promise.reject(new Error('offline')));
  vi.spyOn(console, 'error').mockImplementation(() => undefined);

  // Imported once the plugins are stubbed, which web reads when the module loads; registered as
  // web's bootstrap registers them.
  const { PluginCardExtensions, PluginDraftExtensions, PluginRecordExtensions } =
    await import('../PluginRecordExtensions');

  setRecordExtensions(PluginRecordExtensions);
  setDraftExtensions(PluginDraftExtensions);
  setRecordCardExtensions(PluginCardExtensions);
});

afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
  saved.length = 0;
});

const render = async (element: ReactNode, ready: (container: HTMLElement) => boolean) => {
  const container = document.createElement('div');

  document.body.append(container);
  root = createRoot(container);

  await act(async () => {
    root?.render(createElement(QueryClientProvider, { client: new QueryClient() }, element));
  });
  await vi.waitFor(() => expect(ready(container)).toBe(true));

  return container;
};

/** The headings a member sees: a hidden section's is left out. */
const headings = (container: HTMLElement) =>
  [...container.querySelectorAll('h3')]
    .filter((heading) => !heading.closest('[hidden]'))
    .map((heading) => heading.textContent);

const renderItem = () =>
  render(
    createElement(RecordExtensions, { contentType: 'host:record', contentId: 'r1' }),
    (container) => container.textContent?.includes('details of host:record r1') ?? false,
  );

/** A record's draft from another plugin's page: Create saves the record as `r9`, then the sections. */
const ItemDraft = () => {
  const extensions = useDraftExtensions(
    'host:record',
    { itemId: 'i7' },
    { customerId: 'cu1', companyId: null },
  );

  return createElement(
    'form',
    null,
    extensions.sections,
    createElement(
      'button',
      {
        type: 'button',
        onClick: () => void extensions.save('r9').then(() => saved.push('done')),
      },
      'Create',
    ),
  );
};

const renderDraft = () =>
  render(
    createElement(ItemDraft),
    (container) =>
      (container.textContent?.includes('failing section') ?? false) &&
      (container.textContent?.includes('item i7') ?? false),
  );

describe('other plugins’ sections on a record', () => {
  it('draws each allowed plugin’s sections for the record’s type, a crash kept to its own', async () => {
    const container = await renderItem();

    expect(headings(container)).toEqual(['Details', 'Broken']);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'Beta stopped working',
    );
    expect(container.textContent).not.toContain('Elsewhere');
  });
});

describe('the record’s customer and company', () => {
  it('reach its sections, which may set them', async () => {
    const onChange = vi.fn<(change: TRecordContactsChange) => void>();

    const container = await render(
      createElement(RecordExtensions, {
        contentType: 'host:record',
        contentId: 'r1',
        contacts: { customerId: 'cu1', companyId: null, onChange },
      }),
      (drawn) => drawn.textContent?.includes('for cu1') ?? false,
    );

    const button = [...container.querySelectorAll('button')].find(
      (each) => each.textContent === 'for cu1',
    );

    await act(async () => {
      button?.click();
    });

    expect(onChange).toHaveBeenCalledWith({ customerId: 'cu2' });
  });
});

describe('other plugins’ lines on a record’s card', () => {
  it('draws each allowed plugin’s line for the record’s type, leaving off one that crashes', async () => {
    const container = await render(
      createElement(RecordCardExtensions, { contentType: 'host:record', contentId: 'r1' }),
      (drawn) => drawn.textContent?.includes('line of r1') ?? false,
    );

    expect(container.textContent).toBe('line of r1');
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });
});

describe('other plugins’ sections in a draft', () => {
  it('draws each plugin’s draft section with what the opener passed and the draft’s contacts', async () => {
    const container = await renderDraft();

    expect(headings(container)).toEqual(['Details', 'Failing']);
    expect(container.textContent).toContain('item i7 for cu1');
  });

  it('saves every section once the record is saved, one that fails not stopping the rest', async () => {
    const container = await renderDraft();

    await act(async () => {
      container.querySelector('button')?.click();
    });
    await vi.waitFor(() => expect(saved).toEqual(['item i7 on r9', 'done']));
  });
});
