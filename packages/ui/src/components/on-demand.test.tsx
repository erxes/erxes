// @vitest-environment happy-dom
import { describe, expect, it } from 'vite-plus/test';
import { actUntil, setupDomRender } from '../lib/render-in-dom';
import { Input } from './input';

const render = setupDomRender();

describe('MaskInput before imask loads', () => {
  it('keeps its label, then gives way to the masked input', async () => {
    const container = render(
      <>
        <label htmlFor="amount">Amount</label>
        <Input.Number id="amount" name="amount" aria-describedby="amount-hint" value={120} />
        <p id="amount-hint">Minutes</p>
      </>,
    );

    const standIn = container.querySelector('input');

    expect(standIn?.readOnly).toBe(true);
    expect([...(standIn?.labels ?? [])].map((label) => label.textContent)).toEqual(['Amount']);
    expect(standIn?.name).toBe('amount');
    expect(standIn?.getAttribute('aria-describedby')).toBe('amount-hint');
    expect(standIn?.value).toBe('120');

    await actUntil(() => container.querySelector('input')?.readOnly === false);

    const input = container.querySelector('input');

    expect(input?.readOnly).toBe(false);
    expect([...(input?.labels ?? [])].map((label) => label.textContent)).toEqual(['Amount']);
  });
});
