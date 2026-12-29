// @vitest-environment happy-dom
import type { AssistantAppearance } from '@erxes/core-contract';
import { act, createElement, Profiler } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { AgentBloub } from '../AgentBloub';

const LOOK: AssistantAppearance = { body: 'squircle', color: 'blue', expression: 'attentive' };

const page = {
  root: null as Root | null,
  box: document.createElement('div'),
  renders: 0,
  now: 0,
  frames: new Map<number, FrameRequestCallback>(),
  asked: 0,
  still: false,
};

/** Runs the browser's next frames, as `seconds` of them would pass. */
const play = (seconds: number) => {
  for (let passed = 0; passed < seconds; passed += 0.04) {
    const due = [...page.frames.values()];

    page.frames.clear();
    page.now += 40;
    due.forEach((frame) => frame(page.now));
  }
};

/** A pointer event on the avatar, a little right of its middle. */
const point = (type: string) =>
  page.box.querySelector('svg')?.dispatchEvent(new PointerEvent(type, { clientX: 5 }));

const show = async (props: Partial<Parameters<typeof AgentBloub>[0]>, count = 1) => {
  page.root = createRoot(page.box);

  await act(async () => {
    await import('../bloub/BloubAvatar');
    page.root?.render(
      createElement(
        Profiler,
        { id: 'faces', onRender: () => (page.renders += 1) },
        Array.from({ length: count }, (_, key) =>
          createElement(AgentBloub, { key, appearance: LOOK, size: 'sm', ...props }),
        ),
      ),
    );
  });
  await vi.waitFor(() => expect(page.box.querySelectorAll('svg')).toHaveLength(count));
};

beforeEach(() => {
  // `now` goes on: a page's clock never runs back.
  Object.assign(page, { renders: 0, asked: 0, still: false });
  page.frames.clear();
  document.body.append(page.box);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', () => ({
    matches: page.still,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => {
    page.asked += 1;
    page.frames.set(page.asked, frame);

    return page.asked;
  });
  vi.stubGlobal('cancelAnimationFrame', (handle: number) => page.frames.delete(handle));
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(private readonly seen: (entries: { isIntersecting: boolean }[]) => void) {}
      observe() {
        this.seen([{ isIntersecting: true }]);
      }
      disconnect() {
        this.seen([]);
      }
    },
  );
});

afterEach(async () => {
  await act(async () => page.root?.unmount());
  vi.unstubAllGlobals();
});

describe("an AI employee's face", () => {
  it('moves while it works, without rendering again', async () => {
    await show({ dot: 'working' });

    const before = page.box.innerHTML;
    const { renders } = page;

    play(1);

    expect(page.box.innerHTML).not.toBe(before);
    expect(page.renders).toBe(renders);
  });

  it('shares one timer between all that move, and stops it when they leave', async () => {
    await show({ dot: 'working' }, 12);
    play(0.2);

    expect(page.frames.size).toBe(1);

    await act(async () => page.root?.render(null));

    expect(page.frames.size).toBe(0);
  });

  it('asks for no frames at rest', async () => {
    await show({ dot: 'scheduled' });

    expect(page.asked).toBe(0);
  });

  it('answers a member who points at it, each time differently, then rests', async () => {
    await show({ dot: 'scheduled' });

    const rest = page.box.innerHTML;

    const greeting = async () => {
      point('pointerenter');
      await vi.waitFor(() => expect(page.frames.size).toBe(1));
      play(0.3);

      const during = page.box.innerHTML;

      play(2);

      return during;
    };

    const first = await greeting();

    expect(first).not.toBe(rest);
    expect(page.box.innerHTML).toBe(rest);
    expect(page.frames.size).toBe(0);
    expect(await greeting()).not.toBe(first);
  });

  it('lets a pointer pass over without a move', async () => {
    await show({ dot: 'scheduled' });
    point('pointerenter');
    point('pointerleave');
    await new Promise((done) => setTimeout(done, 120));

    expect(page.asked).toBe(0);
  });

  it('goes further each time it is pressed again', async () => {
    await show({ dot: 'scheduled' });

    const moves = [0, 1, 2, 3].map(() => {
      point('pointerdown');
      play(0.5);

      return page.box.innerHTML;
    });

    expect(new Set(moves).size).toBe(4);
  });

  it('stays still for a member who asked for less motion', async () => {
    page.still = true;
    await show({ dot: 'working' });
    point('pointerdown');

    expect(page.asked).toBe(0);
  });
});
