/** Every phone and browser plays these; WebM and Ogg don't play on iPhones. */
const PLAYS_EVERYWHERE = 'audio/mp4';

const WAV = { rate: 16_000, header: 44 };

/** How often the loudness is read, and the most bars a waveform keeps. */
const SAMPLE_MS = 100;

const MAX_BARS = 48;

export interface Recorded {
  file: File;
  voice: { seconds: number; wave: number[] };
}

export interface Recording {
  /** Ends it and answers the sound. */
  finish: () => Promise<Recorded>;
  /** Ends it and throws the sound away. */
  cancel: () => void;
}

/** The loudest of each stretch of levels, scaled so the loudest bar is 100. */
const waveOf = (levels: number[]) => {
  const per = Math.max(1, Math.ceil(levels.length / MAX_BARS));
  const loudest = Math.max(0.01, ...levels);

  return Array.from({ length: Math.ceil(levels.length / per) }, (_, bar) =>
    Math.round((Math.max(...levels.slice(bar * per, (bar + 1) * per)) / loudest) * 100),
  );
};

const writeText = (view: DataView, at: number, text: string) =>
  Array.from(text).forEach((letter, index) =>
    view.setUint8(at + index, letter.codePointAt(0) ?? 0),
  );

/** 16-bit mono WAV from samples between -1 and 1. */
const wavOf = (samples: Float32Array) => {
  const view = new DataView(new ArrayBuffer(WAV.header + samples.length * 2));

  writeText(view, 0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeText(view, 8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, WAV.rate, true);
  view.setUint32(28, WAV.rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeText(view, 36, 'data');
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, index) =>
    view.setInt16(WAV.header + index * 2, Math.max(-1, Math.min(1, sample)) * 0x7f_ff, true),
  );

  return new Blob([view], { type: 'audio/wav' });
};

/** A browser that records only WebM or Ogg (Firefox): the same sound as WAV. */
const asWav = async (blob: Blob, context: AudioContext) => {
  const sound = await context.decodeAudioData(await blob.arrayBuffer());
  const offline = new OfflineAudioContext(1, Math.ceil(sound.duration * WAV.rate), WAV.rate);
  const source = offline.createBufferSource();

  source.buffer = sound;
  source.connect(offline.destination);
  source.start();

  return wavOf((await offline.startRendering()).getChannelData(0));
};

/** Reads how loud the microphone is while it records. */
const meter = (context: AudioContext, stream: MediaStream) => {
  const analyser = context.createAnalyser();
  const samples = new Uint8Array(analyser.fftSize);
  const levels: number[] = [];

  context.createMediaStreamSource(stream).connect(analyser);

  const timer = setInterval(() => {
    analyser.getByteTimeDomainData(samples);
    levels.push(samples.reduce((most, sample) => Math.max(most, Math.abs(sample - 128)), 0) / 128);
  }, SAMPLE_MS);

  return { levels, stop: () => clearInterval(timer) };
};

/** Records the microphone; rejects when the member or the browser refuses it. */
export const startRecording = async (): Promise<Recording> => {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const plays = MediaRecorder.isTypeSupported(PLAYS_EVERYWHERE);
  const recorder = new MediaRecorder(stream, plays ? { mimeType: PLAYS_EVERYWHERE } : {});
  const context = new AudioContext();
  const loudness = meter(context, stream);
  const chunks: Blob[] = [];
  const startedAt = performance.now();

  recorder.addEventListener('dataavailable', (event) => chunks.push(event.data));
  recorder.start();

  const release = () => {
    loudness.stop();
    stream.getTracks().forEach((track) => track.stop());
  };

  return {
    finish: async () => {
      const seconds = (performance.now() - startedAt) / 1000;

      const ended = new Promise<void>((resolve) => {
        recorder.addEventListener('stop', () => resolve(), { once: true });
      });

      recorder.stop();
      await ended;
      release();

      const sound = new Blob(chunks, { type: PLAYS_EVERYWHERE });
      const blob = plays ? sound : await asWav(new Blob(chunks), context);

      await context.close();

      return {
        file: new File([blob], plays ? 'voice.m4a' : 'voice.wav', { type: blob.type }),
        voice: { seconds: Math.round(seconds * 10) / 10, wave: waveOf(loudness.levels) },
      };
    },
    cancel: () => {
      recorder.stop();
      release();
      void context.close();
    },
  };
};
