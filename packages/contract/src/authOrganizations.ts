import { z } from 'zod';
import { base } from './authBase';

/** A member's organisations on one server: more than one person rarely has, and never pages. */
const MAX_ORGANIZATIONS = 100;

export const organizationsContract = {
  organizations: base
    .route({
      method: 'GET',
      path: '/auth/organizations',
      summary: 'List my organisations',
      description:
        "This server's organisations where the signed-in member's email is an active member who signs in, by name, this one included. Empty unless the server sets ORG_SWITCHER",
    })
    .output(
      z.object({
        data: z.array(z.object({ id: z.string(), name: z.string() })).max(MAX_ORGANIZATIONS),
      }),
    ),
  switchOrganization: base
    .route({
      method: 'POST',
      path: '/auth/switch',
      summary: 'Open another of my organisations',
      description:
        "Where to send the browser to open one of `auth.organizations`: a link that signs the member in there once, within a minute. An account with a higher role than this one (owner, then admin) gets its organisation's plain address, where they sign in. 404 NOT_FOUND for any other organisation",
    })
    .input(z.object({ organizationId: z.string().min(1).max(64) }))
    .output(z.object({ url: z.url() })),
};
