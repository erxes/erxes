import { IconArrowUp, IconMicrophone, IconTrash } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, IconTip, Spinner, useToast } from 'erxes-ui';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { uploadErrorMessage, uploadFile } from '~/lib/files';
import { clock } from './clock';
import { useSendMessage } from './useChat';
import type { Recorded, Recording } from './voiceRecording';

/** Sends a recorded sound as a voice message. */
const useSendVoice = (place: { channelId: string; threadId?: string; replyToId?: string }) => {
  const { toast } = useToast();
  const send = useSendMessage();

  return useMutation({
    mutationFn: async ({ file, voice }: Recorded) => {
      const { id } = await uploadFile(file);

      return send.mutateAsync({
        ...place,
        // What notifications and older apps show.
        body: `🎤 ${clock(voice.seconds)}`,
        fileIds: [id],
        voice,
      });
    },
    onError: (error) => toast({ variant: 'destructive', title: uploadErrorMessage(error) }),
  });
};

/** The member's recording: started by the microphone button, let go when the composer closes. */
export const useVoiceRecorder = (
  place: { channelId: string; threadId?: string; replyToId?: string },
  onSent: () => void,
) => {
  const { t } = useTranslation('chat');
  const { toast } = useToast();
  const recording = useRef<Recording | null>(null);
  const [active, setActive] = useState(false);
  const send = useSendVoice(place);

  useEffect(() => () => recording.current?.cancel(), []);

  const start = async () => {
    try {
      const { startRecording } = await import('./voiceRecording');

      recording.current = await startRecording();
      setActive(true);
    } catch {
      toast({
        variant: 'destructive',
        title: t('no-microphone', 'The microphone is off'),
        description: t(
          'no-microphone-hint',
          'Allow it for this site in your browser, then try again.',
        ),
      });
    }
  };

  const drop = () => {
    recording.current?.cancel();
    recording.current = null;
    setActive(false);
  };

  const finish = async () => {
    const recorded = await recording.current?.finish();

    recording.current = null;
    setActive(false);

    if (recorded) send.mutate(recorded, { onSuccess: onSent });
  };

  return { active, sending: send.isPending, start, drop, finish };
};

type Recorder = ReturnType<typeof useVoiceRecorder>;

export const RecordButton = ({ recorder }: { recorder: Recorder }) => {
  const { t } = useTranslation('chat');
  const label = t('record-voice', 'Record a voice message');

  return (
    <IconTip label={label}>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={label}
        disabled={recorder.sending}
        onClick={() => void recorder.start()}
      >
        {recorder.sending ? <Spinner size="sm" /> : <IconMicrophone />}
      </Button>
    </IconTip>
  );
};

/** In the composer's place while recording: how long it has run, throw it away or send it. */
export const RecordingBar = ({ recorder }: { recorder: Recorder }) => {
  const { t } = useTranslation('chat');
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setSeconds((passed) => passed + 1), 1000);

    return () => clearInterval(timer);
  }, []);

  return (
    <div className="flex h-14 items-center gap-3 px-3">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t('discard-voice', 'Throw the recording away')}
        onClick={recorder.drop}
      >
        <IconTrash />
      </Button>
      <span className="size-2.5 shrink-0 rounded-full bg-destructive motion-safe:animate-pulse" />
      <span role="timer" className="text-sm font-medium text-foreground tabular-nums">
        {clock(seconds)}
      </span>
      <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
        {t('recording', 'Recording…')}
      </span>
      <Button
        type="button"
        size="icon"
        aria-label={t('send-voice', 'Send the voice message')}
        onClick={() => void recorder.finish()}
      >
        <IconArrowUp />
      </Button>
    </div>
  );
};
