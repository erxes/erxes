import type { ChatCall, ChatCallEntry } from '@erxes/core-contract';
import type { DisconnectReason, Participant, Room, Track } from 'livekit-client';

/** Someone's sound and picture in a call; a track is null while it is off. */
interface CallPerson {
  userId: string;
  audio: MediaStreamTrack | null;
  video: MediaStreamTrack | null;
  screen: MediaStreamTrack | null;
  screenAudio: MediaStreamTrack | null;
}

/** What the call looks like now; a new object on every change. */
export interface CallView {
  /** `moved`: the member took the call on another device or tab. */
  status: 'connecting' | 'on' | 'reconnecting' | 'failed' | 'moved';
  me: CallPerson | null;
  others: CallPerson[];
  /** Who speaks loudest now. */
  speaking: string | null;
  /** What the browser or the system keeps from the call. */
  blocked: 'audio' | 'video' | null;
  devices: MediaDeviceInfo[];
  /** The id of the microphone, camera and speaker in use. */
  inUse: Partial<Record<MediaDeviceKind, string>>;
}

const CONNECTING: CallView = {
  status: 'connecting',
  me: null,
  others: [],
  speaking: null,
  blocked: null,
  devices: [],
  inUse: {},
};

const DEVICE_KINDS = ['audioinput', 'videoinput', 'audiooutput'] as const;

/** The call library is larger than the rest of chat, so it loads as a call rings or starts. */
export const loadCalls = () => import('livekit-client');

type LiveKit = Awaited<ReturnType<typeof loadCalls>>;

const trackOf = (person: Participant, source: Track.Source) => {
  const publication = person.getTrackPublication(source);

  return publication && !publication.isMuted ? (publication.track?.mediaStreamTrack ?? null) : null;
};

const personOf = (person: Participant, { Track: { Source } }: LiveKit): CallPerson => ({
  userId: person.identity,
  audio: trackOf(person, Source.Microphone),
  video: trackOf(person, Source.Camera),
  screen: trackOf(person, Source.ScreenShare),
  screenAudio: trackOf(person, Source.ScreenShareAudio),
});

/** Asks for smaller cameras as more people join: the tiles shrink, and so should the traffic. */
const sizeCameras = (
  { Track: { Source }, VideoQuality }: LiveKit,
  { remoteParticipants }: Room,
) => {
  const [large, medium] = [remoteParticipants.size <= 2, remoteParticipants.size <= 6];
  const smaller = medium ? VideoQuality.MEDIUM : VideoQuality.LOW;

  remoteParticipants.forEach((person) =>
    person.getTrackPublication(Source.Camera)?.setVideoQuality(large ? VideoQuality.HIGH : smaller),
  );
};

/**
 * This tab's connection to a call's sound and picture on the LiveKit server. `subscribe` and
 * `getView` feed `useSyncExternalStore`; `close` hangs up, also while it still connects.
 */
export class CallSession {
  private readonly listeners = new Set<() => void>();
  private view = CONNECTING;
  private room: Room | null = null;
  private closed = false;

  constructor(private readonly kind: ChatCall['kind']) {}

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);

    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly getView = () => this.view;

  /** Joins with the member's key to the call. */
  open(key: Pick<ChatCallEntry, 'url' | 'token'>) {
    this.connect(key).catch(() => this.change({ status: 'failed' }));
  }

  close() {
    this.closed = true;
    void this.room?.disconnect();
  }

  toggleMicrophone() {
    this.attempt('audio', ({ localParticipant: me }) =>
      me.setMicrophoneEnabled(!me.isMicrophoneEnabled),
    );
  }

  toggleCamera() {
    this.attempt('video', ({ localParticipant: me }) => me.setCameraEnabled(!me.isCameraEnabled));
  }

  toggleScreen() {
    this.attempt(null, ({ localParticipant: me }) =>
      me.setScreenShareEnabled(!me.isScreenShareEnabled, { audio: true }),
    );
  }

  pickDevice({ kind, deviceId }: MediaDeviceInfo) {
    this.attempt(null, (room) => room.switchActiveDevice(kind, deviceId));
  }

  /** How the member's own sound reaches the server; nothing until the first report comes back. */
  async quality() {
    const { Track: Tracks, LocalAudioTrack } = await loadCalls();

    const microphone = this.room?.localParticipant.getTrackPublication(
      Tracks.Source.Microphone,
    )?.track;

    const stats =
      microphone instanceof LocalAudioTrack ? await microphone.getSenderStats() : undefined;

    if (stats?.roundTripTime === undefined) return {};

    const lost = stats.packetsLost ?? 0;
    const sent = stats.packetsSent ?? 0;

    return {
      delayMs: Math.round(stats.roundTripTime * 1000),
      ...(sent > 0 && { lostPercent: Math.min(100, Math.max(0, (lost / sent) * 100)) }),
    };
  }

  private change(next: Partial<CallView>) {
    if (this.closed) return;

    this.view = { ...this.view, ...next };
    this.listeners.forEach((listener) => listener());
  }

  private refresh(liveKit: LiveKit, room: Room) {
    sizeCameras(liveKit, room);
    this.change({
      me: personOf(room.localParticipant, liveKit),
      others: [...room.remoteParticipants.values()].map((person) => personOf(person, liveKit)),
      speaking: room.activeSpeakers[0]?.identity ?? null,
      inUse: Object.fromEntries(
        DEVICE_KINDS.map((kind) => [kind, room.getActiveDevice(kind)] as const),
      ),
    });
  }

  private async listDevices({ Room: Rooms }: LiveKit) {
    this.change({ devices: await Rooms.getLocalDevices(undefined, false) });
  }

  /** A microphone or camera the browser refuses shows as `blocked`; the call goes on without it. */
  private attempt(what: CallView['blocked'], work: (room: Room) => Promise<unknown>) {
    if (!this.room) return;

    const settled = (blocked: CallView['blocked']) => {
      if (what && blocked !== this.view.blocked) this.change({ blocked });
    };

    work(this.room)
      .then(() => (this.view.blocked === what ? null : this.view.blocked))
      .catch(() => what)
      .then(settled)
      .catch(() => undefined);
  }

  private async connect({ url, token }: Pick<ChatCallEntry, 'url' | 'token'>) {
    const liveKit = await loadCalls();

    if (this.closed) return;

    // `dynacast` stops sending a picture size nobody watches.
    const room = new liveKit.Room({ dynacast: true });

    this.room = room;
    this.listen(liveKit, room);
    await room.connect(url, token);

    // Hung up while it connected.
    if (this.closed) {
      await room.disconnect();

      return;
    }

    this.change({ status: 'on' });
    this.refresh(liveKit, room);
    this.attempt('audio', ({ localParticipant }) => localParticipant.setMicrophoneEnabled(true));

    if (this.kind === 'video')
      this.attempt('video', ({ localParticipant }) => localParticipant.setCameraEnabled(true));
  }

  private listen(liveKit: LiveKit, room: Room) {
    const { RoomEvent, DisconnectReason: Reason } = liveKit;
    const refresh = () => this.refresh(liveKit, room);
    const listDevices = () => void this.listDevices(liveKit);

    [
      RoomEvent.ParticipantConnected,
      RoomEvent.ParticipantDisconnected,
      RoomEvent.TrackSubscribed,
      RoomEvent.TrackUnsubscribed,
      RoomEvent.TrackMuted,
      RoomEvent.TrackUnmuted,
      RoomEvent.LocalTrackUnpublished,
      RoomEvent.ActiveSpeakersChanged,
      RoomEvent.ActiveDeviceChanged,
    ].forEach((event) => room.on(event, refresh));

    room.on(RoomEvent.LocalTrackPublished, () => {
      refresh();
      // Browsers name the devices only once one of them is allowed.
      listDevices();
    });
    room.on(RoomEvent.MediaDevicesChanged, listDevices);
    room.on(RoomEvent.Reconnecting, () => this.change({ status: 'reconnecting' }));
    room.on(RoomEvent.Reconnected, () => {
      this.change({ status: 'on' });
      refresh();
    });
    room.on(RoomEvent.Disconnected, (reason?: DisconnectReason) =>
      this.change({ status: reason === Reason.DUPLICATE_IDENTITY ? 'moved' : 'failed' }),
    );
  }
}
