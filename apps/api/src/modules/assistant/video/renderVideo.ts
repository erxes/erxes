import { constants, existsSync } from 'node:fs';
import { access, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeCancelSignal, renderMedia, selectComposition } from '@remotion/renderer';
import { randomUUID, sha256 } from '~/lib/crypto';
import { workerGate } from '~/lib/workers';
import { logger } from '~/logger';
import { type StudioProps, VIDEO_DIMENSIONS } from './studio/types';

const log = logger.child({ component: 'video' });

const COMPOSITION_ID = 'StudioVideo';
const RENDER_TIMEOUT_MS = 120_000;

const CHROMIUM_CANDIDATES = [
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
];

const renderGate = workerGate(1, 4);

let cachedBundle: { hash: string; promise: Promise<string> } | null = null;
let cachedBrowser: Promise<string | undefined> | null = null;

const prebuiltStudioDir = () => {
  const built = join(import.meta.dirname, 'video-studio');

  return existsSync(join(built, 'index.html')) ? built : null;
};

const resolveStudioSourceDir = () => {
  const local = join(import.meta.dirname, 'studio');

  if (existsSync(join(local, 'index.ts'))) return local;

  throw new Error('Remotion video studio files not found');
};

const hashDirectory = async (dir: string) => {
  const names = (await readdir(dir)).toSorted();

  const parts = await Promise.all(
    names.map(async (name) => `${name}\0${await readFile(join(dir, name), 'utf8')}`),
  );

  return sha256(parts.join('\0')).slice(0, 16);
};

const detectBrowserExecutable = async () => {
  const found = await Promise.all(
    CHROMIUM_CANDIDATES.map((candidate) =>
      access(candidate, constants.X_OK).then(
        () => candidate,
        () => undefined,
      ),
    ),
  );

  return found.find((candidate) => candidate !== undefined);
};

const browserExecutable = () => {
  cachedBrowser ??= detectBrowserExecutable();

  return cachedBrowser;
};

const ensureStudioBundle = async () => {
  const prebuilt = prebuiltStudioDir();

  if (prebuilt) return prebuilt;

  const studioDir = resolveStudioSourceDir();
  const hash = await hashDirectory(studioDir);

  if (cachedBundle?.hash === hash) return cachedBundle.promise;

  const outDir = join(tmpdir(), `erxes-video-studio-${hash}`);

  const promise = (async () => {
    if (existsSync(join(outDir, 'index.html'))) return outDir;

    log.info({ hash }, 'video: bundling remotion studio');

    const { bundle } = await import('@remotion/bundler');

    return bundle({
      entryPoint: join(studioDir, 'index.ts'),
      outDir,
    });
  })().catch((error: unknown) => {
    if (cachedBundle?.hash === hash) cachedBundle = null;

    throw error;
  });

  cachedBundle = { hash, promise };

  return promise;
};

interface LocalAudioServer {
  url: string;
  close: () => Promise<void>;
}

const serveAudioBuffer = async (bytes: Buffer, contentType: string): Promise<LocalAudioServer> => {
  const token = randomUUID();

  const server: Server = createServer((req, res) => {
    if (req.url !== `/${token}`) {
      res.statusCode = 404;
      res.end();

      return;
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Length', String(bytes.length));
    res.setHeader('Accept-Ranges', 'bytes');
    res.end(bytes);
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const address = server.address();

  if (!address || typeof address === 'string') {
    server.close();
    throw new Error('Could not bind local audio server');
  }

  const { port } = address satisfies AddressInfo;

  return {
    url: `http://127.0.0.1:${port}/${token}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
};

export interface RenderStudioResult {
  bytes: Buffer;
  durationSeconds: number;
  width: number;
  height: number;
  fps: number;
}

const executeRender = async (
  props: StudioProps,
  audio?: { bytes: Buffer; contentType: string },
  signal?: AbortSignal,
): Promise<RenderStudioResult> => {
  const serveUrl = await ensureStudioBundle();
  const chrome = await browserExecutable();
  const workDir = await mkdtemp(join(tmpdir(), 'erxes-video-render-'));
  const outputLocation = join(workDir, 'output.mp4');
  const audioServer = audio ? await serveAudioBuffer(audio.bytes, audio.contentType) : null;
  const { cancelSignal, cancel } = makeCancelSignal();
  const onAbort = () => cancel();

  if (signal?.aborted) cancel();
  else signal?.addEventListener('abort', onAbort, { once: true });

  const timer = setTimeout(() => cancel(), RENDER_TIMEOUT_MS);

  try {
    const inputProps: StudioProps = audioServer ? { ...props, audioUrl: audioServer.url } : props;

    const composition = await selectComposition({
      serveUrl,
      id: COMPOSITION_ID,
      inputProps,
      browserExecutable: chrome ?? null,
      chromiumOptions: { enableMultiProcessOnLinux: true },
      timeoutInMilliseconds: 45_000,
      cancelSignal,
    });

    await renderMedia({
      composition,
      serveUrl,
      codec: 'h264',
      pixelFormat: 'yuv420p',
      outputLocation,
      inputProps,
      browserExecutable: chrome ?? null,
      chromiumOptions: { enableMultiProcessOnLinux: true },
      timeoutInMilliseconds: 60_000,
      cancelSignal,
      logLevel: 'error',
    });

    const bytes = await readFile(outputLocation);
    const dims = VIDEO_DIMENSIONS[props.aspect];

    return {
      bytes,
      durationSeconds: Number((composition.durationInFrames / composition.fps).toFixed(1)),
      width: dims.width,
      height: dims.height,
      fps: composition.fps,
    };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
    await audioServer?.close();
    await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
};

/** Renders a StudioProps spec into an H.264 MP4 buffer via Remotion. */
export const renderStudioVideo = async (
  props: StudioProps,
  audio?: { bytes: Buffer; contentType: string },
  signal?: AbortSignal,
): Promise<RenderStudioResult> => {
  const timeout = AbortSignal.timeout(RENDER_TIMEOUT_MS);
  const wait = signal ? AbortSignal.any([timeout, signal]) : timeout;
  const slot = await renderGate.acquire(wait);

  if (slot === 'full')
    throw new Error('Too many videos are rendering right now; try again shortly');

  if (slot === 'timed-out') {
    throw new Error(
      signal?.aborted ? 'Video render cancelled' : 'Timed out waiting for a video render slot',
    );
  }

  try {
    return await executeRender(props, audio, signal);
  } finally {
    renderGate.release();
  }
};
