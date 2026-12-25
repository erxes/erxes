import type { CHAT_CALL_KINDS } from '@erxes/core-db/enums';
import { newId, openScope } from '@erxes/core-db';
import { AccessToken, RoomServiceClient, ServerError, TrackSource } from 'livekit-server-sdk';
import { config } from '~/config';
import { fail } from '~/http/errors';
import { logger } from '~/logger';

const log = logger.child({ component: 'chat.calls' });

type Kind = (typeof CHAT_CALL_KINDS)[number];

/** What people may send in each kind of call; the LiveKit server turns the rest down. */
const SOURCES: Record<Kind, TrackSource[]> = {
  voice: [TrackSource.MICROPHONE],
  video: [
    TrackSource.MICROPHONE,
    TrackSource.CAMERA,
    TrackSource.SCREEN_SHARE,
    TrackSource.SCREEN_SHARE_AUDIO,
  ],
};

/** How long a key opens the call; LiveKit renews it for whoever is in. */
const KEY_SECONDS = 600;

/** How long an empty room waits for people, and for the last one to come back. */
const EMPTY_SECONDS = 120;

const server = () => {
  const { url, apiKey, apiSecret } = config.chat.calls;

  return url && apiKey && apiSecret ? { url, apiKey, apiSecret } : null;
};

/** Whether the server has calls set up. */
export const callsEnabled = () => server() !== null;

const calls = () => {
  const found = server();

  if (!found) throw new Error('LiveKit is not set up on this server');

  return found;
};

const rooms = () => {
  if (openScope()) throw new Error('LiveKit was called inside a database transaction');

  const { url, apiKey, apiSecret } = calls();

  return new RoomServiceClient(url, apiKey, apiSecret, { requestTimeout: 10 });
};

/**
 * One member's way into the call: the LiveKit server and their key to the room. They are in it by
 * their id, never their name, and once: joining on another device moves the call there.
 */
export const roomKey = async (room: string, kind: Kind, userId: string) => {
  const { url, apiKey, apiSecret } = calls();
  const key = new AccessToken(apiKey, apiSecret, { identity: userId, ttl: KEY_SECONDS });

  key.addGrant({
    room,
    roomJoin: true,
    canSubscribe: true,
    canPublish: true,
    canPublishSources: SOURCES[kind],
    canPublishData: false,
  });

  return { url, token: await key.toJwt() };
};

/** Opens a room, and answers CALL_FAILED, which the apps can show, when LiveKit doesn't. */
export const openRoom = async () => {
  const name = `call-${newId()}`;

  try {
    await rooms().createRoom({
      name,
      emptyTimeout: EMPTY_SECONDS,
      departureTimeout: EMPTY_SECONDS,
    });
  } catch (error) {
    log.error({ err: error }, 'chat: LiveKit did not open the call');

    throw fail('CALL_FAILED', 'The call could not be connected. Try again in a moment');
  }

  return name;
};

/** Puts everyone out of the room and closes it; one that is already gone is closed. */
export const closeRoom = (name: string) =>
  rooms()
    .deleteRoom(name)
    .catch((error: unknown) => {
      if (!(error instanceof ServerError && error.status === 404)) throw error;
    });
