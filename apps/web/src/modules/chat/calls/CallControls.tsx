import {
  IconMicrophone,
  IconMicrophoneOff,
  IconPhoneOff,
  IconScreenShare,
  IconScreenShareOff,
  IconSettings,
  IconVideo,
  IconVideoOff,
} from '@tabler/icons-react';
import { Button, DropdownMenu, IconTip } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { CallSession, CallView } from './callSession';

/** A round control: on, or off and standing out. */
const Control = ({
  label,
  off = false,
  disabled,
  onClick,
  children,
}: {
  label: string;
  off?: boolean;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) => (
  <IconTip label={label}>
    <Button
      variant={off ? 'outline' : 'secondary'}
      size="round"
      className="size-10"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </Button>
  </IconTip>
);

const KINDS = ['audioinput', 'videoinput', 'audiooutput'] as const;

/** Which microphone, camera and speaker the call uses. */
const DeviceMenu = ({
  session,
  view,
  camera,
}: {
  session: CallSession;
  view: CallView;
  camera: boolean;
}) => {
  const { t } = useTranslation('chat');
  const label = t('call-devices', 'Microphone, camera and speaker');

  const titles = {
    audioinput: t('microphone', 'Microphone'),
    videoinput: t('camera', 'Camera'),
    audiooutput: t('speaker', 'Speaker'),
  };

  const groups = KINDS.filter((kind) => camera || kind !== 'videoinput').flatMap((kind) => {
    const devices = view.devices.filter((device) => device.kind === kind && device.deviceId);

    return devices.length ? [{ kind, devices }] : [];
  });

  if (!groups.length) return null;

  return (
    <DropdownMenu>
      <DropdownMenu.Trigger
        render={
          <Button variant="secondary" size="round" className="size-10" aria-label={label}>
            <IconSettings />
          </Button>
        }
      />
      <DropdownMenu.Content align="center" className="max-w-80">
        {groups.map(({ kind, devices }) => (
          <DropdownMenu.RadioGroup
            key={kind}
            value={view.inUse[kind]}
            onValueChange={(id) => {
              const device = devices.find((one) => one.deviceId === id);

              if (device) session.pickDevice(device);
            }}
          >
            <DropdownMenu.Label>{titles[kind]}</DropdownMenu.Label>
            {devices.map((device) => (
              <DropdownMenu.RadioItem key={device.deviceId} value={device.deviceId}>
                <span className="truncate">{device.label || titles[kind]}</span>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        ))}
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};

/** Phones share no screen from the browser. */
const canShareScreen = () => 'getDisplayMedia' in navigator.mediaDevices;

/** Microphone, camera, screen, devices, and hanging up. */
export const CallControls = ({
  session,
  view,
  camera,
  onHangUp,
}: {
  session: CallSession;
  view: CallView;
  /** A video call; a voice call has no camera or screen. */
  camera: boolean;
  onHangUp: () => void;
}) => {
  const { t } = useTranslation('chat');
  const off = view.me === null || view.status !== 'on';
  const heard = Boolean(view.me?.audio);
  const seen = Boolean(view.me?.video);
  const sharing = Boolean(view.me?.screen);

  return (
    <div className="flex shrink-0 items-center justify-center gap-2 p-3">
      <Control
        label={heard ? t('mute-me', 'Mute yourself') : t('unmute-me', 'Unmute yourself')}
        off={!heard}
        disabled={off}
        onClick={() => session.toggleMicrophone()}
      >
        {heard ? <IconMicrophone /> : <IconMicrophoneOff className="text-destructive-text" />}
      </Control>
      {camera && (
        <Control
          label={
            seen ? t('camera-off', 'Turn the camera off') : t('camera-on', 'Turn the camera on')
          }
          off={!seen}
          disabled={off}
          onClick={() => session.toggleCamera()}
        >
          {seen ? <IconVideo /> : <IconVideoOff className="text-destructive-text" />}
        </Control>
      )}
      {camera && canShareScreen() && (
        <Control
          label={
            sharing ? t('stop-sharing', 'Stop sharing') : t('share-screen', 'Share your screen')
          }
          disabled={off}
          onClick={() => session.toggleScreen()}
        >
          {sharing ? <IconScreenShareOff className="text-destructive-text" /> : <IconScreenShare />}
        </Control>
      )}
      <DeviceMenu session={session} view={view} camera={camera} />
      <IconTip label={t('hang-up', 'Leave the call')}>
        <Button
          variant="destructive"
          size="round"
          className="h-10 w-14"
          aria-label={t('hang-up', 'Leave the call')}
          onClick={onHangUp}
        >
          <IconPhoneOff />
        </Button>
      </IconTip>
    </div>
  );
};
