// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it, vi } from 'vite-plus/test';
import { setupDomRender } from '../../lib/render-in-dom';
import type { TConditionField } from './conditions';
import { FieldPicker } from './FieldPicker';

const render = setupDomRender();

const orders = { label: 'Orders', fields: [] };
const itemRelation = { label: 'Items', fields: [] };

const FIELDS: TConditionField[] = [
  { path: 'firstName', label: 'First name', type: 'text' },
  { path: 'custom.vip', label: 'VIP', type: 'boolean', group: 'custom' },
  {
    path: 'subject.related.cyberdyne.orders.count',
    label: 'Orders: count',
    type: 'number',
    group: 'plugin',
    groupLabel: 'Cyberdyne',
    relation: orders,
  },
  {
    path: 'subject.related.cyberdyne.orders.sum.total',
    label: 'Orders: Total (total)',
    type: 'number',
    group: 'plugin',
    groupLabel: 'Cyberdyne',
    relation: orders,
  },
  {
    path: 'custom.oscorp',
    label: 'Oscorp points',
    type: 'number',
    group: 'plugin',
    groupLabel: 'Cyberdyne',
  },
  {
    path: 'subject.related.stark.items.count',
    label: 'Items: count',
    type: 'number',
    group: 'plugin',
    groupLabel: 'Stark',
    relation: itemRelation,
  },
];

const items = (container: HTMLElement) =>
  [...container.querySelectorAll('[cmdk-item]')].map((item) => item.textContent);

const headings = (container: HTMLElement) =>
  [...container.querySelectorAll('[cmdk-group-heading]')].map((item) => item.textContent);

/** The rows search leaves showing. */
const shown = (container: HTMLElement) =>
  [...container.querySelectorAll<HTMLElement>('[cmdk-item]')]
    .filter((item) => !item.closest('[hidden]'))
    .map((item) => item.textContent);

const click = (container: HTMLElement, text: string) =>
  act(() => {
    [...container.querySelectorAll<HTMLElement>('[cmdk-item]')]
      .find((item) => item.textContent?.includes(text))
      ?.click();
  });

/** Types into the search as a member would, so cmdk filters the rows. */
const type = (container: HTMLElement, text: string) =>
  act(() => {
    const input = container.querySelector('input');

    if (!input) throw new Error('No search input');

    // Past React's own value tracker, so the input event reads as a change.
    Reflect.set(HTMLInputElement.prototype, 'value', text, input);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });

const pick = () => vi.fn<(field: TConditionField) => void>();

describe('FieldPicker', () => {
  it('lists core’s fields, and each plugin as one row with its field count', () => {
    const container = render(<FieldPicker fields={FIELDS} onSelect={pick()} />);

    expect(headings(container)).toEqual(['Apps', 'Fields', 'Properties']);
    expect(items(container)).toEqual(['Cyberdyne3', 'Stark1', 'First name', 'VIP']);
  });

  it('opens a plugin on its own page, its fields first, then a section per relation', () => {
    const onSelect = pick();
    const container = render(<FieldPicker fields={FIELDS} onSelect={onSelect} />);

    click(container, 'Cyberdyne');

    expect(headings(container)).toEqual(['Cyberdyne', 'Orders']);
    expect(items(container)).toEqual(['All fields', 'Oscorp points', 'Count', 'Total (total)']);

    click(container, 'Total');

    expect(onSelect).toHaveBeenCalledWith(FIELDS[3]);

    click(container, 'All fields');

    expect(items(container)).toEqual(['Cyberdyne3', 'Stark1', 'First name', 'VIP']);
  });

  it('opens on the plugin of the field picked now', () => {
    const container = render(
      <FieldPicker fields={FIELDS} value="subject.related.stark.items.count" onSelect={pick()} />,
    );

    expect(headings(container)).toEqual(['Items']);
  });

  it('searches every plugin’s fields from the first page, with whole labels', () => {
    const container = render(<FieldPicker fields={FIELDS} onSelect={pick()} />);

    type(container, 'count');

    expect(shown(container)).toEqual(['Orders: count', 'Items: count']);
  });

  it('lists Data Extensions fields as custom fields: members’ under Properties, a plugin’s on its page', () => {
    const data: TConditionField[] = [
      ...FIELDS,
      { path: 'subject.data.tier', label: 'Tier', type: 'select', group: 'custom' },
      {
        path: 'subject.data.total_spent',
        label: 'Total spent',
        type: 'number',
        group: 'plugin',
        groupLabel: 'Cyberdyne',
      },
    ];

    const container = render(<FieldPicker fields={data} onSelect={pick()} />);

    expect(items(container)).toEqual(['Cyberdyne4', 'Stark1', 'First name', 'VIP', 'Tier']);

    click(container, 'Cyberdyne');

    expect(items(container)).toEqual([
      'All fields',
      'Oscorp points',
      'Total spent',
      'Count',
      'Total (total)',
    ]);
  });

  it('matches words, not letters scattered through a field’s path', () => {
    const container = render(<FieldPicker fields={FIELDS} onSelect={pick()} />);

    type(container, 'total');

    expect(shown(container)).toEqual(['Orders: Total (total)']);

    type(container, 'stark count');

    expect(shown(container)).toEqual(['Items: count']);
  });
});
