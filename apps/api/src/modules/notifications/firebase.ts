import { JWT } from 'google-auth-library';
import { z } from 'zod';
import { config } from '~/config';

const Account = z.object({
  project_id: z.string().regex(/^[a-z0-9-]+$/),
  client_email: z.email(),
  private_key: z.string().min(1),
});

const Failure = z.object({
  error: z.object({ details: z.array(z.object({ errorCode: z.string().optional() })) }),
});

let client: JWT | undefined;

const credentials = async () => {
  const account = Account.parse(JSON.parse(config.assistantFirebaseCredentials ?? '{}'));
  client ??= new JWT({
    email: account.client_email,
    transporterOptions: { timeout: 15000 },
    key: account.private_key,
    scopes: ['https://www.googleapis.com/auth/firebase.messaging'],
  });
  const { token } = await client.getAccessToken();

  if (!token) throw new Error('Missing Firebase access token');

  return { token, project: account.project_id };
};

/** Use notification payloads so the OS can display an alert with the app closed.
 * Keep conversation text, questions and record names off the lock screen. */
export const sendAssistantPush = async (token: string, id: string, body: string) => {
  // Never let an OAuth error containing credentials reach the job log.
  const access = await credentials().catch(() => {
    throw new Error('Assistant Firebase authentication failed');
  });

  const response = await fetch(
    `https://fcm.googleapis.com/v1/projects/${access.project}/messages:send`,
    {
      method: 'POST',
      signal: AbortSignal.timeout(15000),
      headers: { authorization: 'Bearer ' + access.token, 'content-type': 'application/json' },
      body: JSON.stringify({
        message: {
          token,
          notification: { title: 'erxes Assistant', body },
          data: { notificationId: id },
          android: { priority: 'high', notification: { tag: id, default_sound: true } },
          apns: { headers: { 'apns-collapse-id': id }, payload: { aps: { sound: 'default' } } },
        },
      }),
    },
  );

  if (response.ok) return 'sent';
  const failure = Failure.safeParse(await response.json()).data;

  if (failure?.error.details.some((detail) => detail.errorCode === 'UNREGISTERED'))
    return 'expired';
  throw new Error(`Assistant Firebase delivery failed (HTTP ${response.status})`);
};
