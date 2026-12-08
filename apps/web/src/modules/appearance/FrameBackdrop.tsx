import { cn } from 'erxes-ui';
import type { Appearance } from '@erxes/core-contract/authAppearance';
import { frameFillVars, resolveFrameStyle } from './frames';

type FrameColor = Appearance['frameColor'];

const PARTICLE_COUNT = 18;

// Spread over the width with staggered starts and three sizes, so the fall looks loose but
// renders the same each time. The theme's class sets the smallest size.
const PARTICLES = Array.from({ length: PARTICLE_COUNT }, (_, index) => index);

const Particle = ({ effect, index }: { effect: 'snow' | 'petals'; index: number }) => {
  const cssVariables: Record<`--${string}`, string> = {
    '--particle-left': `${(index * 53) % 100}%`,
    '--particle-delay': `${-((index * 1.7) % 14)}s`,
    '--particle-duration': `${11 + ((index * 7) % 9)}s`,
    '--particle-step': String(index % 3),
  };

  return (
    <span
      className={cn('frame-particle', effect === 'snow' ? 'frame-snow' : 'frame-petal')}
      style={cssVariables}
    />
  );
};

/**
 * The frame's ground behind a framed layout, with its theme's motion when it has one. Still,
 * the aurora's glows and the snow or petals stay where they are.
 */
export const FrameBackdrop = ({ color, still }: { color: FrameColor; still: boolean }) => {
  const { effect, ...frame } = resolveFrameStyle(color);
  const cssVariables = frameFillVars(frame);

  return (
    <div
      aria-hidden
      data-still={still || undefined}
      className="frame-fill pointer-events-none absolute inset-0 overflow-hidden"
      style={cssVariables}
    >
      {effect === 'aurora' && (
        <>
          <span className="frame-glow frame-glow-violet" />
          <span className="frame-glow frame-glow-cyan" />
          <span className="frame-glow frame-glow-pink" />
        </>
      )}
      {(effect === 'snow' || effect === 'petals') &&
        PARTICLES.map((index) => <Particle key={index} effect={effect} index={index} />)}
    </div>
  );
};
