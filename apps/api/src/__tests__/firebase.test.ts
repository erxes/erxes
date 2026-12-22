import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { config } from '~/config';
import { sendAssistantPush } from '~/modules/notifications/firebase';

vi.mock('google-auth-library', () => ({
  JWT: class {
    async getAccessToken() {
      return { token: 'test-access' };
    }
  },
}));

const saved = config.assistantFirebaseCredentials;
const token = 'test-assistant-device-token';
const id = 'alert-1';
const body = 'Your Assistant reply is ready.';

describe('Assistant Firebase delivery', () => {
  afterEach(() => {
    config.assistantFirebaseCredentials = saved;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('sends an OS alert through FCM v1 and distinguishes unregistered phones from outages', async () => {
    config.assistantFirebaseCredentials = JSON.stringify({
      project_id: 'test-project',
      client_email: 'test@example.com',
      private_key: 'test-only',
    });

    const send = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ name: 'sent' }))
      .mockResolvedValueOnce(
        Response.json({ error: { details: [{ errorCode: 'UNREGISTERED' }] } }, { status: 404 }),
      )
      .mockResolvedValueOnce(Response.json({ error: { message: 'try again' } }, { status: 503 }));

    vi.stubGlobal('fetch', send);
    expect(await sendAssistantPush(token, id, body)).toBe('sent');
    const [url, options] = send.mock.calls[0] ?? [];
    expect(url).toBe('https://fcm.googleapis.com/v1/projects/test-project/messages:send');
    expect(options?.headers).toMatchObject({ authorization: 'Bearer test-access' });

    if (typeof options?.body !== 'string') throw new Error('Expected an FCM JSON body');
    expect(JSON.parse(options.body)).toMatchObject({
      message: {
        token,
        notification: { title: 'erxes Assistant', body },
        data: { notificationId: id },
        android: { notification: { tag: id } },
        apns: { headers: { 'apns-collapse-id': id } },
      },
    });
    expect(await sendAssistantPush(token, id, body)).toBe('expired');
    await expect(sendAssistantPush(token, id, body)).rejects.toThrow('HTTP 503');
  });
});
