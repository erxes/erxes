// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it } from 'vite-plus/test';
import { setupDomRender } from '../../lib/render-in-dom';
import { PanelDescriptionField } from './PanelDescriptionField';
import { PanelExpansionContext } from './panelExpansion';
import { PanelField } from './PanelField';
import { PanelSection } from './PanelSection';

const render = setupDomRender();

const Contact = ({ phone, website }: { phone: string; website: string }) => (
  <PanelSection title="Contact">
    <PanelField label="Name">Bat</PanelField>
    <PanelField label="Phone" empty={!phone}>
      {phone}
    </PanelField>
    <PanelField label="Website" empty={!website}>
      {website}
    </PanelField>
  </PanelSection>
);

const button = (container: HTMLElement) =>
  container.querySelector<HTMLElement>('button, [role=button]');

describe('PanelSection', () => {
  it('leads with the filled fields and shows the empty ones when asked', () => {
    const container = render(<Contact phone="" website="" />);

    expect(container.textContent).toContain('Name');
    expect(container.textContent).not.toContain('Phone');
    expect(button(container)?.getAttribute('aria-expanded')).toBe('false');

    act(() => button(container)?.click());

    expect(container.textContent).toContain('Phone');
    expect(container.textContent).toContain('Website');
    expect(button(container)?.getAttribute('aria-expanded')).toBe('true');
  });

  it('shows the empty ones to a member who may only read', () => {
    const container = render(
      <fieldset disabled>
        <Contact phone="" website="" />
      </fieldset>,
    );

    expect(button(container)?.matches(':disabled')).toBe(false);

    act(() => button(container)?.click());

    expect(container.textContent).toContain('Phone');
  });

  it('has no button when nothing is empty', () => {
    expect(button(render(<Contact phone="99112233" website="acme.mn" />))).toBeNull();
  });
});

const description = (value: string, readonly = false) => (
  <PanelDescriptionField
    label="Description"
    value={value}
    scope="test"
    readonly={readonly}
    onSave={() => undefined}
  />
);

const empty = JSON.stringify([{ id: 'b1', type: 'paragraph', content: [] }]);

describe('PanelDescriptionField', () => {
  it('is one line to add a description while there is none', () => {
    const container = render(description(empty));

    expect(container.querySelectorAll('button')).toHaveLength(1);
    expect(container.textContent).not.toContain('Description');

    act(() => button(container)?.click());

    expect(container.textContent).toContain('Description');
  });

  it('shows nothing when it is empty and can not be edited', () => {
    expect(render(description('', true)).textContent).toBe('');
  });

  it("shows the editor at once on the record's own page", () => {
    const container = render(
      <PanelExpansionContext.Provider value={{ expanded: true }}>
        {description('')}
      </PanelExpansionContext.Provider>,
    );

    expect(container.textContent).toContain('Description');
  });
});
