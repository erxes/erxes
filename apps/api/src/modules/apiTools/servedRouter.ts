import type { AnyRouter } from '@orpc/server';

let served: AnyRouter = {};

/** Core's procedures, as an agent's call finds them; the app sets them once at start. */
export const serveRouter = (router: AnyRouter) => {
  served = router;
};

export const servedRouter = () => served;
