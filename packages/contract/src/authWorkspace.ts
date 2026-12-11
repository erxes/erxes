import { z } from 'zod';
import { base } from './authBase';
import { PluginName } from './values';

/** An app's way into a workspace: a plugin's employee API, by its OpenAPI document. */
const EmployeeApi = z.object({
  plugin: PluginName,
  /** The document's address; its `servers` name where the API answers. */
  docs: z.url(),
});

export const workspaceContract = {
  workspace: base
    .route({
      method: 'GET',
      path: '/auth/workspace',
      summary: 'Find a workspace for an employee app',
      description:
        "The organisation `subdomain`, the address or DEFAULT_SUBDOMAIN names (else a self-hosted server's only one) and its running plugins' employee APIs, so an employee app signs in there. 404 NOT_FOUND when that names none",
    })
    .input(z.object({ subdomain: z.string().trim().max(63).optional() }))
    .output(
      z.object({
        organization: z.object({ id: z.string(), name: z.string() }),
        employeeApis: z.array(EmployeeApi),
      }),
    ),
};
