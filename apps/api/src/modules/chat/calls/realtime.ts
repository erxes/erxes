import type { CHAT_CALL_KINDS } from '@erxes/core-db/enums';
import { openScope } from '@erxes/core-db';
import { z } from 'zod';
import { config } from '~/config';
import { fail } from '~/http/errors';
import { logger } from '~/logger';

const log = logger.child({ component: 'chat.calls' });

type Kind = (typeof CHAT_CALL_KINDS)[number];

/**
 * The RealtimeKit preset people join with, which says what they may send. Every app starts with
 * Cloudflare's own `group_call_participant`; `erxes_voice` is made from it the first time, because
 * Cloudflare bills sound alone at a quarter of the price only in an audio room.
 */
const VIDEO_PRESET = 'group_call_participant';

const VOICE_PRESET = 'erxes_voice';

const PRESETS: Record<Kind, string> = { voice: VOICE_PRESET, video: VIDEO_PRESET };

/** Cloudflare turned a call to RealtimeKit down. */
class RealtimeRefused extends Error {
  constructor(
    readonly status: number,
    path: string,
    reason: string,
  ) {
    super(`RealtimeKit ${path}: ${status} ${reason}`);
  }
}

const Refusal = z.object({ error: z.object({ message: z.string() }) });

const Answer = z.object({ data: z.unknown() });

/** Whether the server has calls set up. */
export const callsEnabled = () => {
  const { accountId, appId, token } = config.chat.calls;

  return Boolean(accountId && appId && token);
};

const request = async <T extends z.ZodType>(
  path: string,
  schema: T,
  send?: { method: 'POST' | 'PATCH'; body: Record<string, unknown> },
) => {
  if (openScope()) throw new Error('RealtimeKit was called inside a database transaction');

  const { apiUrl, accountId, appId, token } = config.chat.calls;

  const response = await fetch(`${apiUrl}/accounts/${accountId}/realtime/kit/${appId}${path}`, {
    method: send?.method ?? 'GET',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    ...(send && { body: JSON.stringify(send.body) }),
    signal: AbortSignal.timeout(10_000),
  });

  const answer: unknown = await response.json().catch(() => null);

  if (!response.ok)
    throw new RealtimeRefused(
      response.status,
      path,
      Refusal.safeParse(answer).data?.error.message ?? '',
    );

  return schema.parse(Answer.parse(answer).data);
};

const Preset = z.object({
  permissions: z.looseObject({}),
  ui: z.looseObject({}),
  config: z.looseObject({}),
});

const makeVoicePreset = async () => {
  const presets = await request(
    '/presets',
    z.array(z.object({ id: z.string(), name: z.string() })),
  );

  const source = presets.find((preset) => preset.name === VIDEO_PRESET);

  if (!source) throw new Error(`the RealtimeKit app has no ${VIDEO_PRESET} preset`);

  const { permissions, ui, config: settings } = await request(`/presets/${source.id}`, Preset);

  await request('/presets', z.unknown(), {
    method: 'POST',
    body: {
      name: VOICE_PRESET,
      ui,
      config: { ...settings, view_type: 'AUDIO_ROOM' },
      permissions: {
        ...permissions,
        media: {
          audio: { can_produce: 'ALLOWED' },
          video: { can_produce: 'NOT_ALLOWED' },
          screenshare: { can_produce: 'NOT_ALLOWED' },
        },
      },
    },
  });
};

const Participant = z.object({ token: z.string() });

/** Cloudflare gets the member's id, never their name: the apps know who it is. */
const addParticipant = (meetingId: string, kind: Kind, userId: string) =>
  request(`/meetings/${meetingId}/participants`, Participant, {
    method: 'POST',
    body: { preset_name: PRESETS[kind], custom_participant_id: userId },
  });

/** Logs why Cloudflare said no and answers CALL_FAILED, which the apps can show. */
const orFail = <T>(work: Promise<T>) =>
  work.catch((error: unknown) => {
    log.error({ err: error }, 'chat: Cloudflare did not open the call');

    throw fail('CALL_FAILED', 'The call could not be connected. Try again in a moment');
  });

/** A key to the meeting's sound and picture for one member. */
export const participantToken = (meetingId: string, kind: Kind, userId: string) =>
  orFail(
    addParticipant(meetingId, kind, userId)
      .catch(async (error: unknown) => {
        if (!(error instanceof RealtimeRefused && error.status === 404 && kind === 'voice'))
          throw error;

        await makeVoicePreset();

        return addParticipant(meetingId, kind, userId);
      })
      .then((participant) => participant.token),
  );

export const createMeeting = () =>
  orFail(
    request('/meetings', z.object({ id: z.string() }), {
      method: 'POST',
      body: { title: 'erxes call' },
    }).then((meeting) => meeting.id),
  );

/** Nobody can join the meeting any more; one that is already gone is closed. */
export const closeMeeting = (meetingId: string) =>
  request(`/meetings/${meetingId}`, z.unknown(), {
    method: 'PATCH',
    body: { status: 'INACTIVE' },
  }).catch((error: unknown) => {
    if (!(error instanceof RealtimeRefused && error.status === 404)) throw error;
  });
