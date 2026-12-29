import type { AssistantAppearance } from '@erxes/core-contract';
import { type RefObject, useEffect, useEffectEvent, useRef } from 'react';
import { cyclic } from './engine/math';
import type { MoveName } from './engine/moves';

type Expression = AssistantAppearance['expression'];

const LIVELY: MoveName[] = ['hop', 'shimmy', 'skip', 'perk'];
const CALM: MoveName[] = ['perk', 'tilt', 'hop', 'peek'];
const CURIOUS: MoveName[] = ['tilt', 'peek', 'perk', 'hop'];
const TIMID: MoveName[] = ['duck', 'peek', 'tilt'];
const DROWSY: MoveName[] = ['stretch', 'tilt', 'duck'];
const GRUMPY: MoveName[] = ['shake', 'duck', 'perk'];

/** How each character greets a member who points at it. */
const GREETINGS: Record<Expression, MoveName[]> = {
  neutral: CALM,
  attentive: CALM,
  proud: CALM,
  excited: LIVELY,
  happy: LIVELY,
  laughing: LIVELY,
  surprised: LIVELY,
  curious: CURIOUS,
  confused: CURIOUS,
  wary: CURIOUS,
  shy: TIMID,
  sad: TIMID,
  scared: TIMID,
  sleepy: DROWSY,
  bored: DROWSY,
  angry: GRUMPY,
};

/** Pressed again and again, it goes further each time. */
const PRESSES: MoveName[] = ['squish', 'shake', 'flip', 'roll'];

/** A pointer only passing over a list sets nothing off. */
const REST_MS = 70;
const AGAIN_MS = 1500;

/**
 * Runs `react` when the member points at, tabs to or presses the avatar or the button or link it
 * is in. `seed` is the greeting it starts from, so a row of one character does not move as one.
 */
export const useReactions = (
  avatar: RefObject<Element | null>,
  { expression, seed }: { expression: Expression; seed: number },
  react: (move: MoveName, side: number, kind: 'greet' | 'press') => void,
) => {
  const greeted = useRef(seed);
  const pressed = useRef({ count: 0, at: -AGAIN_MS });

  const greet = useEffectEvent((side: number) => {
    react(cyclic(GREETINGS[expression], greeted.current), side, 'greet');
    greeted.current += 1;
  });

  const press = useEffectEvent((side: number, at: number) => {
    const count = at - pressed.current.at < AGAIN_MS ? pressed.current.count + 1 : 0;

    pressed.current = { count, at };
    react(cyclic(PRESSES, count), side, 'press');
  });

  useEffect(() => {
    const area = avatar.current?.closest('a, button') ?? avatar.current;

    if (!area) return;

    const listening = new AbortController();
    const { signal } = listening;
    let resting = 0;

    const sideOf = (x: number) => {
      const box = avatar.current?.getBoundingClientRect();

      return box && x < box.left + box.width / 2 ? -1 : 1;
    };

    const onEnter = (event: Event) => {
      if (!(event instanceof PointerEvent) || event.pointerType === 'touch') return;

      const { clientX } = event;

      window.clearTimeout(resting);
      resting = window.setTimeout(() => greet(sideOf(clientX)), REST_MS);
    };

    const onPress = (event: Event) => {
      window.clearTimeout(resting);

      if (event instanceof PointerEvent) press(sideOf(event.clientX), event.timeStamp);
    };

    const onFocus = () => {
      if (area.matches(':focus-visible')) greet(1);
    };

    area.addEventListener('pointerenter', onEnter, { signal });
    area.addEventListener('pointerleave', () => window.clearTimeout(resting), { signal });
    area.addEventListener('pointerdown', onPress, { signal });
    area.addEventListener('focus', onFocus, { signal });

    return () => {
      window.clearTimeout(resting);
      listening.abort();
    };
  }, [avatar]);
};
