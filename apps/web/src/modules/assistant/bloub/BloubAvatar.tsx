import type { AssistantAppearance } from '@erxes/core-contract';
import { useMediaQuery } from 'erxes-ui';
import { type Ref, useEffect, useId, useRef, useState } from 'react';
import { COLORS } from './colors';
import { BotEngine } from './engine/engine';
import type { BotFrame } from './engine/frame';
import { lookTarget, TURN_TIME } from './engine/gaze';
import { HALF_VIEWBOX as VB } from './engine/math';
import { STATES, type AvatarState } from './engine/poses';
import { startFrames, stopFrames, useAttention, useFrameLoop } from './useFrameLoop';
import { useReactions } from './useReactions';

export interface BloubAvatarProps {
  size: number;
  appearance: AssistantAppearance;
  state?: AvatarState;
  animated?: boolean;
  follow?: boolean;
  label?: string;
}

interface SvgProps {
  frame: BotFrame;
  size: number;
  color: AssistantAppearance['color'];
  label?: string;
  svgRef?: Ref<SVGSVGElement>;
}

/** The body in three tones of its color, lit from above, and eyes dark enough for all of them. */
const paintOf = (color: AssistantAppearance['color']) => {
  const ink = COLORS[color];
  const mixed = (other: string, share: number) => `color-mix(in oklab, ${ink}, ${other} ${share}%)`;

  return {
    light: mixed('white', 30),
    ink,
    shade: mixed('black', 14),
    // `ink` is the text color, so its eyes are the page showing through.
    eye: color === 'ink' ? 'var(--color-background)' : mixed('black', 84),
    glint: color === 'ink' ? ink : 'white',
  };
};

const NO_EYE: BotFrame['eyes'][number] = {
  d: 'M0 0',
  width: 0,
  matrix: 'matrix(1,0,0,1,0,0)',
  alpha: 0,
  glint: { x: 0, y: 0, r: 0 },
};

const NO_DOT: BotFrame['dots'][number] = { x: 0, y: 0, r: 0, opacity: 0 };

const SIDES = [0, 1] as const;

const BotSvg = ({ frame, size, color, label, svgRef }: SvgProps) => {
  const id = useId();
  const paint = paintOf(color);
  const body = `url(#${id})`;

  return (
    <svg
      ref={svgRef}
      width={size}
      height={size}
      viewBox={`${-VB} ${-VB} ${VB * 2} ${VB * 2}`}
      role={label ? 'img' : 'presentation'}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      // A jump may leave the frame.
      overflow="visible"
    >
      <radialGradient id={id} cx="0.38" cy="0.12" r="1">
        <stop offset="0" stopColor={paint.light} />
        <stop offset="0.55" stopColor={paint.ink} />
        <stop offset="1" stopColor={paint.shade} />
      </radialGradient>
      <path data-part="body" d={frame.bodyPath} transform={frame.bodyMatrix} fill={body} />
      {SIDES.map((side) => {
        const { d, width, matrix, alpha, glint } = frame.eyes[side] ?? NO_EYE;

        return (
          <g key={side} data-part="eye" transform={matrix} opacity={alpha}>
            <path d={d} strokeWidth={width} stroke={paint.eye} strokeLinecap="round" fill="none" />
            <circle cx={glint.x} cy={glint.y} r={glint.r} fill={paint.glint} />
          </g>
        );
      })}
      {SIDES.map((side) => {
        const { x, y, r, opacity } = frame.dots[side] ?? NO_DOT;

        return (
          <circle key={side} data-part="dot" cx={x} cy={y} r={r} opacity={opacity} fill={body} />
        );
      })}
    </svg>
  );
};

const put = (node: Element | null | undefined, values: Record<string, string | number>) => {
  if (!node) return;

  for (const [name, value] of Object.entries(values)) {
    if (node.getAttribute(name) !== String(value)) node.setAttribute(name, String(value));
  }
};

/** Moves a drawn avatar to `frame` on the page itself, so no frame goes through React. */
const drawFrame = (svg: SVGSVGElement, frame: BotFrame) => {
  put(svg.querySelector('[data-part=body]'), { d: frame.bodyPath, transform: frame.bodyMatrix });

  svg.querySelectorAll('[data-part=eye]').forEach((node, side) => {
    const { d, width, matrix, alpha, glint } = frame.eyes[side] ?? NO_EYE;

    put(node, { transform: matrix, opacity: alpha });
    put(node.firstElementChild, { d, 'stroke-width': width });
    put(node.lastElementChild, { cx: glint.x, cy: glint.y, r: glint.r });
  });

  svg.querySelectorAll('[data-part=dot]').forEach((node, side) => {
    const { x, y, r, opacity } = frame.dots[side] ?? NO_DOT;

    put(node, { cx: x, cy: y, r, opacity });
  });
};

type Resolved = Required<Pick<BloubAvatarProps, 'state'>> &
  Omit<BloubAvatarProps, 'state' | 'animated' | 'follow'>;

const stills = new Map<string, BotFrame>();

/** A look's still frame, worked out once however many avatars wear it. */
const stillOf = (state: AvatarState, { body, expression }: AssistantAppearance) => {
  const key = `${state}|${body}|${expression}`;
  const known = stills.get(key);

  if (known) return known;

  const frame = new BotEngine(state, body, expression).sample(STATES[state].frozenAt);

  stills.set(key, frame);

  return frame;
};

/** A number of its own for an avatar, so a row of them does not blink or greet as one. */
const seedOf = (id: string) =>
  Array.from(id).reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 6000, 7);

/** An avatar that holds still, and moves only while it answers the member. */
const RestingAvatar = ({ appearance, state, ...rest }: Resolved) => {
  const { body, color, expression } = appearance;
  const seed = seedOf(useId());
  const still = stillOf(state, appearance);
  const svg = useRef<SVGSVGElement>(null);
  const running = useRef<{ engine: BotEngine; clock: number; stop: () => void } | null>(null);

  const start = () => {
    const calm = STATES[state].frozenAt;
    const engine = new BotEngine(state, body, expression);

    const step = (seconds: number) => {
      run.clock += seconds;

      if (!svg.current) return;

      if (engine.reaction(run.clock)) {
        drawFrame(svg.current, engine.sample(run.clock, calm));
      } else {
        run.stop();
        running.current = null;
        drawFrame(svg.current, still);
      }
    };

    const run = { engine, clock: calm, stop: () => stopFrames(step) };

    running.current = run;
    startFrames(step);

    return run;
  };

  useReactions(svg, { expression, seed }, (move, side, kind) => {
    if (running.current && kind === 'greet') return;

    const { engine, clock } = running.current ?? start();

    engine.react(move, side, clock);
  });

  useEffect(() => () => running.current?.stop(), []);

  return <BotSvg frame={still} color={color} svgRef={svg} {...rest} />;
};

const AnimatedAvatar = ({
  appearance,
  state,
  follow = false,
  ...rest
}: Resolved & Pick<BloubAvatarProps, 'follow'>) => {
  const { body, color, expression } = appearance;
  const seed = seedOf(useId());
  const start = seed / 100;
  const [engine] = useState(() => new BotEngine(state, body, expression));
  // React draws the first frame and never changes it: the loop draws every later one.
  const [first] = useState(() => engine.sample(start));
  const svg = useRef<SVGSVGElement>(null);
  const turning = useRef<number | null>(null);
  const nodded = useRef({ edits: 0, side: 1 });
  const attention = useAttention(follow);

  const clock = useFrameLoop(svg, start, (seconds) => {
    if (!svg.current) return;

    if (follow && !STATES[engine.state].ownFace) {
      const box = svg.current.getBoundingClientRect();

      turning.current ??= seconds;
      engine.setLook(
        lookTarget({
          pointer: attention.current.point,
          box,
          viewport: { width: window.innerWidth, height: window.innerHeight },
          turning: seconds - turning.current,
        }),
        seconds,
      );

      const { edits } = attention.current;

      // One nod for the letters typed during it, to the other side each time.
      if (edits !== nodded.current.edits && !engine.reaction(seconds)) {
        nodded.current = { edits, side: -nodded.current.side };
        engine.react('nod', nodded.current.side, seconds);
      }
    } else if (turning.current !== null) {
      turning.current = null;
      engine.setLook(null, seconds, TURN_TIME);
    }

    drawFrame(svg.current, engine.sample(seconds));
  });

  useReactions(svg, { expression, seed }, (move, side, kind) => {
    if (kind === 'press' || !engine.reaction(clock.current))
      engine.react(move, side, clock.current);
  });

  useEffect(() => engine.setState(state, clock.current), [engine, clock, state]);
  useEffect(() => engine.setBody(body, clock.current), [engine, clock, body]);
  useEffect(() => engine.setFace(expression, clock.current), [engine, clock, expression]);

  return <BotSvg frame={first} color={color} svgRef={svg} {...rest} />;
};

/** A still picture, for a member who asked for less motion. */
const FrozenAvatar = ({ appearance, state, ...rest }: Resolved) => (
  <BotSvg frame={stillOf(state, appearance)} color={appearance.color} {...rest} />
);

export const BloubAvatar = ({
  animated = true,
  state = 'idle',
  follow,
  ...props
}: BloubAvatarProps) => {
  const still = useMediaQuery('(prefers-reduced-motion: reduce)');

  if (still) return <FrozenAvatar state={state} {...props} />;

  if (animated) return <AnimatedAvatar state={state} follow={follow} {...props} />;

  const { body, expression } = props.appearance;

  // A new look starts afresh, so no move of the old one draws over it.
  return <RestingAvatar key={`${state}|${body}|${expression}`} state={state} {...props} />;
};
