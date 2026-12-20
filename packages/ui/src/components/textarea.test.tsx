// @vitest-environment happy-dom
import type { ComponentProps } from 'react';
import { describe, expect, it } from 'vite-plus/test';
import { setupDomRender } from '../lib/render-in-dom';
import { InputGroup } from './input-group';
import { Textarea } from './textarea';

const render = setupDomRender();

const classesOf = (props: ComponentProps<typeof Textarea> = {}) =>
  render(<Textarea aria-label="Note" {...props} />).querySelector('textarea')?.classList;

describe('Textarea', () => {
  it('grows with its text and is not dragged, unless the caller asks for it', () => {
    expect(classesOf()).toContain('field-sizing-content');
    expect(classesOf()).toContain('resize-none');
    expect(classesOf({ resize: 'vertical' })).toContain('resize-y');
    expect(classesOf({ resize: 'vertical' })).not.toContain('resize-none');
  });

  it('starts as high as its rows, and a height from the caller wins', () => {
    const field = render(<Textarea aria-label="Note" rows={8} />).querySelector('textarea');

    expect(field?.style.getPropertyValue('--textarea-rows')).toContain('8 * 1lh');
    expect(field?.classList).toContain('min-h-(--textarea-rows)');
    expect(classesOf({ rows: 2, className: 'min-h-14 max-h-48' })).not.toContain(
      'min-h-(--textarea-rows)',
    );
    expect(classesOf({ className: 'max-h-48' })).not.toContain('max-h-72');
  });

  it('stays one line high when it is cut with an ellipsis', () => {
    const classes = classesOf({ rows: 1, truncate: true });

    expect(classes).toContain('field-sizing-fixed');
    expect(classes).toContain('min-h-0');
    expect(classes).not.toContain('field-sizing-content');
  });

  it('leaves the border and the focus ring to the group around it', () => {
    const field = render(
      <InputGroup>
        <InputGroup.Textarea aria-label="Note" />
      </InputGroup>,
    ).querySelector('textarea');

    expect(field?.classList).toContain('border-0');
    expect(field?.classList).not.toContain('shadow-2xs');
  });
});
