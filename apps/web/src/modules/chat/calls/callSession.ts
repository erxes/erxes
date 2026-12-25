import type { ChatCall } from '@erxes/core-contract';
import type RealtimeKitClient from '@cloudflare/realtimekit';
import type { RTKParticipant } from '@cloudflare/realtimekit';

/** Someone's sound and picture in a call; a track is null while it is off. */
interface CallPerson {
  /** One per device, so the same member can be in twice. */
  peerId: string;
  userId: string;
  audio: MediaStreamTrack | null;
  video: MediaStreamTrack | null;
  screen: MediaStreamTrack | null;
  screenAudio: MediaStreamTrack | null;
}

/** What the call looks like now; a new object on every change. */
export interface CallView {
  status: 'connecting' | 'on' | 'reconnecting' | 'failed';
  me: CallPerson | null;
  others: CallPerson[];
  /** The member speaking last. */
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

type Peer = Pick<
  RTKParticipant,
  | 'id'
  | 'customParticipantId'
  | 'audioEnabled'
  | 'audioTrack'
  | 'videoEnabled'
  | 'videoTrack'
  | 'screenShareEnabled'
  | 'screenShareTracks'
>;

const personOf = (peer: Peer): CallPerson => ({
  peerId: peer.id,
  userId: peer.customParticipantId ?? '',
  audio: peer.audioEnabled ? peer.audioTrack : null,
  video: peer.videoEnabled ? peer.videoTrack : null,
  screen: peer.screenShareEnabled ? peer.screenShareTracks.video : null,
  screenAudio: peer.screenShareEnabled ? peer.screenShareTracks.audio : null,
});

/** Nothing was refused while these are the answers. */
const ALLOWED = new Set(['ACCEPTED', 'NOT_REQUESTED', undefined]);

const blockedIn = ({ self }: RealtimeKitClient, kind: ChatCall['kind']): CallView['blocked'] => {
  if (!ALLOWED.has(self.mediaPermissions.audio)) return 'audio';

  return kind === 'video' && !ALLOWED.has(self.mediaPermissions.video) ? 'video' : null;
};

const inUse = ({ self }: RealtimeKitClient) => {
  const { audio, video, speaker } = self.getCurrentDevices();
  const ids: CallView['inUse'] = {};

  // The SDK leaves out a device it has none of, whatever its types say.
  [audio, video, speaker].forEach((device: MediaDeviceInfo | undefined) => {
    if (device) ids[device.kind] = device.deviceId;
  });

  return ids;
};

/**
 * This tab's connection to a call's sound and picture at Cloudflare. `subscribe` and `getView`
 * feed `useSyncExternalStore`; `close` hangs up, also while it still connects.
 */
export class CallSession {
  private readonly listeners = new Set<() => void>();
  private view = CONNECTING;
  private meeting: RealtimeKitClient | null = null;
  private closed = false;

  constructor(private readonly kind: ChatCall['kind']) {}

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);

    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly getView = () => this.view;

  /** Joins with the member's key to the call (`ChatCallEntry.token`). */
  open(token: string) {
    this.connect(token).catch(() => this.change({ status: 'failed' }));
  }

  close() {
    this.closed = true;
    void this.meeting?.leave();
  }

  toggleMicrophone() {
    this.attempt(({ self }) => (self.audioEnabled ? self.disableAudio() : self.enableAudio()));
  }

  toggleCamera() {
    this.attempt(({ self }) => (self.videoEnabled ? self.disableVideo() : self.enableVideo()));
  }

  toggleScreen() {
    this.attempt(({ self }) =>
      self.screenShareEnabled ? self.disableScreenShare() : self.enableScreenShare(),
    );
  }

  pickDevice(device: MediaDeviceInfo) {
    this.attempt(({ self }) => self.setDevice(device));
  }

  private change(next: Partial<CallView>) {
    if (this.closed) return;

    this.view = { ...this.view, ...next };
    this.listeners.forEach((listener) => listener());
  }

  private readonly refresh = () => {
    if (!this.meeting) return;

    this.change({
      me: personOf(this.meeting.self),
      others: this.meeting.participants.joined.toArray().map(personOf),
      blocked: blockedIn(this.meeting, this.kind),
      inUse: inUse(this.meeting),
    });
  };

  private async listDevices({ self }: RealtimeKitClient) {
    this.change({ devices: await self.getAllDevices() });
  }

  /** A device the browser refuses shows as `blocked`; the call goes on without it. */
  private attempt(work: (client: RealtimeKitClient) => Promise<void>) {
    if (this.meeting) void work(this.meeting).then(this.refresh, this.refresh);
  }

  private async connect(token: string) {
    // The SDK is larger than the rest of chat, so it loads with the first call.
    const { default: RealtimeKit } = await import('@cloudflare/realtimekit');

    if (this.closed) return;

    const client = await RealtimeKit.init({
      authToken: token,
      defaults: { audio: true, video: this.kind === 'video' },
    });

    this.meeting = client;
    this.listen(client);

    if (!this.closed) await client.join();

    // Hung up while it connected: leaving also lets go of the microphone and camera.
    if (this.closed) {
      await client.leave();

      return;
    }

    this.change({ status: 'on' });
    this.refresh();
    await this.listDevices(client);
  }

  private listen(client: RealtimeKitClient) {
    const { self, participants, meta } = client;

    self.on('audioUpdate', this.refresh);
    self.on('videoUpdate', this.refresh);
    self.on('screenShareUpdate', this.refresh);
    self.on('mediaPermissionUpdate', this.refresh);
    self.on('mediaPermissionError', this.refresh);
    self.on('deviceUpdate', this.refresh);
    self.on('deviceListUpdate', () => void this.listDevices(client));
    self.on('roomLeft', ({ state }) => {
      if (state !== 'left') this.change({ status: 'failed' });
    });

    participants.joined.on('participantJoined', this.refresh);
    participants.joined.on('participantLeft', this.refresh);
    participants.joined.on('audioUpdate', this.refresh);
    participants.joined.on('videoUpdate', this.refresh);
    participants.joined.on('screenShareUpdate', this.refresh);
    participants.on('activeSpeaker', ({ peerId }) => this.change({ speaking: peerId }));

    meta.on('socketConnectionUpdate', ({ state }) => {
      if (state === 'connected') this.change({ status: 'on' });
      else if (state === 'reconnecting') this.change({ status: 'reconnecting' });
      else if (state === 'failed') this.change({ status: 'failed' });
    });
  }
}
