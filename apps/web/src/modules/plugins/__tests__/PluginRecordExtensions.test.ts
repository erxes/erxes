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
import { render as renderApp, unmount as unmountApp } from './pluginRecordHarness';

const Icon = () => null;

/** What the sections saved, in order. */
const saved: string[] = [];

const VehicleDetail = ({ contentType, contentId, contacts }: TRecordExtensionProps) =>
  createElement(
    'p',
    null,
    `vehicle of ${contentType} ${contentId}`,
    contacts &&
      createElement(
        'button',
        { type: 'button', onClick: () => contacts.onChange?.({ customerId: 'driver' }) },
        `for ${String(contacts.customerId)}`,
      ),
  );

const VehicleCard = ({ contentId }: TRecordSlotProps) =>
  createElement('p', null, `car of ${contentId}`);

const VehicleNew = ({ defaults, contacts, ref }: TDraftExtensionProps) => {
  useImperativeHandle(
    ref,
    () => ({
      save: async (contentId: string) => {
        saved.push(`car ${String(defaults.carId)} on ${contentId}`);
      },
    }),
    [defaults],
  );

  return createElement(
    'p',
    null,
    `car ${String(defaults.carId)}`,
    contacts && ` for ${String(contacts.customerId)}`,
  );
};

const Broken = () => {
  throw new Error('orders exploded');
};

const FailingNew = ({ ref }: TDraftExtensionProps) => {
  useImperativeHandle(ref, () => ({
    save: async () => {
      throw new Error('orders refused');
    },
  }));

  return createElement('p', null, 'order lines');
};

// A section with nothing to draw for this record.
const Nothing = () => null;

const Crew = ({ contentType, contentId }: TRecordExtensionProps) =>
  createElement('p', null, `crew of ${contentType} ${contentId}`);

const Name = ({ contentId }: TRecordSlotProps) => createElement('span', null, contentId);

/** A deal's Detail, which places other plugins' sections itself. */
const DealDetail = ({ contentType, contentId }: TRecordSlotProps) =>
  createElement(RecordExtensions, { contentType, contentId });

const recordType = (contentType: string, Detail: (props: TRecordSlotProps) => ReactNode) => ({
  contentType,
  title: contentType,
  icon: Icon,
  Title: Name,
  Detail,
  detailPath: (id: string) => `/${contentType.split(':')[0]}/${id}`,
});

// The `./config` each plugin remote exposes.
const CONFIGS: Record<string, unknown> = {
  'tasks_ui/config': {
    name: 'Tasks',
    path: 'tasks',
    recordTypes: [recordType('tasks:task', Name)],
  },
  'sales_ui/config': {
    name: 'Sales',
    path: 'sales',
    recordTypes: [recordType('sales:deal', DealDetail)],
  },
  'garage_ui/config': {
    name: 'Garage',
    path: 'garage',
    recordExtensions: [
      { name: 'crew', title: 'Crew', icon: Icon, hosts: 'all', Detail: Crew },
      {
        name: 'vehicle',
        title: 'Vehicle',
        icon: Icon,
        hosts: ['sales:deal'],
        Detail: VehicleDetail,
        New: VehicleNew,
        Card: VehicleCard,
      },
      { name: 'empty', title: 'Warranty', icon: Icon, hosts: ['sales:deal'], Detail: Nothing },
      { name: 'task', title: 'Task car', icon: Icon, hosts: ['tasks:task'], Detail: VehicleDetail },
    ],
  },
  'shop_ui/config': {
    name: 'Shop',
    path: 'shop',
    recordExtensions: [
      {
        name: 'orders',
        title: 'Orders',
        icon: Icon,
        hosts: ['sales:deal'],
        Detail: Broken,
        Card: Broken,
      },
      { name: 'lines', title: 'Lines', icon: Icon, hosts: ['sales:deal'], New: FailingNew },
    ],
  },
  'hr_ui/config': {
    name: 'HR',
    path: 'hr',
    checkAccess: async () => false,
    recordExtensions: [
      { name: 'payroll', title: 'Payroll', icon: Icon, hosts: 'all', Detail: Crew },
      {
        name: 'staff',
        title: 'Staff',
        icon: Icon,
        hosts: ['sales:deal'],
        Detail: VehicleDetail,
        Card: VehicleCard,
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
    ['tasks_ui', 'sales_ui', 'garage_ui', 'shop_ui', 'hr_ui']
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
  unmountApp();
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

const renderDeal = () =>
  render(
    createElement(RecordExtensions, { contentType: 'sales:deal', contentId: 'd1' }),
    (container) => container.textContent?.includes('vehicle of sales:deal d1') ?? false,
  );

/** A deal's draft from a car's page: Create deal saves the deal as `d9`, then the sections. */
const DealDraft = () => {
  const extensions = useDraftExtensions(
    'sales:deal',
    { carId: 'c7' },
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
        onClick: () => void extensions.save('d9').then(() => saved.push('done')),
      },
      'Create deal',
    ),
  );
};

const renderDraft = () =>
  render(
    createElement(DealDraft),
    (container) =>
      (container.textContent?.includes('order lines') ?? false) &&
      (container.textContent?.includes('car c7') ?? false),
  );

describe('other plugins’ sections on a record', () => {
  it('draws each allowed plugin’s sections for the record’s type, a crash kept to its own', async () => {
    const container = await renderDeal();

    expect(headings(container)).toEqual(['Vehicle', 'Orders']);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'Shop stopped working',
    );
    expect(container.textContent).not.toContain('Task car');
  });
});

/** The section headings on the record the side panel shows at `url`. */
const panelHeadings = async (url: string, record: string) => {
  const container = await renderApp(url);

  await vi.waitFor(() => expect(container.textContent).toContain(`crew of ${record}`));

  return headings(container);
};

describe('a plugin’s section on every record', () => {
  it('shows once on any record, its plugin placing it or not, to members who may use it', async () => {
    expect(await panelHeadings('/tasks?panel=/detail/tasks:task/t1', 'tasks:task t1')).toEqual([
      'Crew',
    ]);
    unmountApp();
    expect(await panelHeadings('/sales?panel=/detail/sales:deal/d1', 'sales:deal d1')).toEqual([
      'Vehicle',
      'Orders',
      'Crew',
    ]);

    const { PluginRecordSections } = await import('../PluginRecordSections');

    const customer = await render(
      createElement(PluginRecordSections, { contentType: 'core:customer', contentId: 'c1' }),
      (container) => container.textContent?.includes('crew of core:customer c1') ?? false,
    );

    expect(headings(customer)).toEqual(['Crew']);
  });
});

describe('the record’s customer and company', () => {
  it('reach its sections, which may set them', async () => {
    const onChange = vi.fn<(change: TRecordContactsChange) => void>();

    const container = await render(
      createElement(RecordExtensions, {
        contentType: 'sales:deal',
        contentId: 'd1',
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

    expect(onChange).toHaveBeenCalledWith({ customerId: 'driver' });
  });
});

describe('other plugins’ lines on a record’s card', () => {
  it('draws each allowed plugin’s line for the record’s type, leaving off one that crashes', async () => {
    const container = await render(
      createElement(RecordCardExtensions, { contentType: 'sales:deal', contentId: 'd1' }),
      (drawn) => drawn.textContent?.includes('car of d1') ?? false,
    );

    expect(container.textContent).toBe('car of d1');
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });
});

describe('other plugins’ sections in a draft', () => {
  it('draws each plugin’s draft section with what the opener passed and the draft’s contacts', async () => {
    const container = await renderDraft();

    expect(headings(container)).toEqual(['Vehicle', 'Lines']);
    expect(container.textContent).toContain('car c7 for cu1');
  });

  it('saves every section once the record is saved, one that fails not stopping the rest', async () => {
    const container = await renderDraft();

    await act(async () => {
      container.querySelector('button')?.click();
    });
    await vi.waitFor(() => expect(saved).toEqual(['car c7 on d9', 'done']));
  });
});
