import { expect, it } from 'vite-plus/test';
import { asksForFix, asksForShorten, withFix } from './uiFix';

it('recognizes correction instructions only at the start of a user turn', () => {
  const check = { role: 'user', content: '[UI check] repair' };
  const limit = { role: 'user', content: '[Word limit] shorten' };
  expect(asksForFix(check)).toBe(true);
  expect(asksForFix(limit)).toBe(false);
  expect(asksForShorten(limit)).toBe(true);
  expect(asksForShorten(check)).toBe(false);
  expect(asksForFix({ ...check, role: 'assistant' })).toBe(false);
  expect(asksForFix({ ...check, content: 'about [UI check]' })).toBe(false);
});

it('keeps tool calls and waits for a nonblank rewrite before hiding old prose', () => {
  const tool = { type: 'tool-call' };
  const prior = { content: [tool, { type: 'text', text: 'long answer' }] };
  const pending = { content: [{ type: 'text', text: '  ' }] };
  expect(withFix([prior, pending], null, 1)).toEqual([prior, pending]);
  const reply = { content: [{ type: 'text', text: 'short' }] };
  expect(withFix([prior, reply], null, 1)).toEqual([
    { content: [tool, { type: 'text', text: '' }] },
    reply,
  ]);
  expect(prior.content).toContainEqual({ type: 'text', text: 'long answer' });
});
