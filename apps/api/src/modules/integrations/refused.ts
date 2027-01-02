import { GatewayError } from '@erxes/plugin-sdk/integrations';

const RETRIED = new Set([408, 409, 425, 429]);

/** Whether an integration clearly said no: asking again won't help, and nothing was done. */
export const refused = (error: unknown): error is GatewayError =>
  error instanceof GatewayError &&
  error.status !== null &&
  error.status >= 400 &&
  error.status < 500 &&
  !RETRIED.has(error.status);
