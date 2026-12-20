import { MeshGradient } from '@paper-design/shaders-react';
import { useMediaQuery } from 'erxes-ui';
import { useMinuteClock } from '~/lib/useMinuteClock';
import { useMemberAppearance } from '~/modules/appearance/useAppearance';
import { useAppliedTheme } from '~/modules/app/ThemeEffect';

// erxes' indigo (hue 277) leaning into violet (295) and orchid (315), from the theme's chart scale.
// A light sky follows the day: rosy at dawn, lavender after noon, deeper violet at dusk.
const DAWN = ['#fbf2ff', '#f4dcff', '#f2f5ff', '#e8bafd', '#dce4ff', '#bb9bff', '#fff4f8'];
const NOON = ['#f6f3ff', '#d3c1ff', '#f2f5ff', '#bb9bff', '#f4dcff', '#99a6ff', '#fbf2ff'];
const DUSK = ['#ede6ff', '#bb9bff', '#e8e0ff', '#9d6dff', '#f4dcff', '#757cff', '#f6f3ff'];
const NIGHT = ['#0c063b', '#3e107b', '#180237', '#4236c9', '#21002e', '#9d6dff', '#2c0b59'];

const lightSky = (hour: number) => {
  if (hour >= 5 && hour < 12) return DAWN;

  return hour >= 12 && hour < 18 ? NOON : DUSK;
};

/**
 * The agent home's sky: a slow mesh of erxes violets that stirs while the member writes.
 * Members who turned motion off, or whose system asks for less, get a still frame.
 */
export const Sky = ({ stirred }: { stirred: boolean }) => {
  const theme = useAppliedTheme();
  const hour = new Date(useMinuteClock()).getHours();
  const { animate } = useMemberAppearance();
  const calm = useMediaQuery('(prefers-reduced-motion: reduce)');
  const moving = animate && !calm;

  return (
    <MeshGradient
      aria-hidden
      className="agent-sky pointer-events-none absolute inset-0 -z-10"
      colors={theme === 'dark' ? NIGHT : lightSky(hour)}
      distortion={stirred ? 1 : 0.85}
      swirl={stirred ? 0.55 : 0.3}
      grainMixer={0.08}
      grainOverlay={theme === 'dark' ? 0.12 : 0.05}
      speed={moving ? (stirred ? 0.55 : 0.16) : 0}
      frame={4200}
      maxPixelCount={1280 * 800}
    />
  );
};
