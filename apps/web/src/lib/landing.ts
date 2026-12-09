import { useLocation } from 'react-router-dom';
import { z } from 'zod';

export const LANDING = { landing: true } as const;

const Landing = z.object({ landing: z.literal(true) });

export const useLanding = () => {
  const location = useLocation();

  return location.key === 'default' || Landing.safeParse(location.state).success;
};
