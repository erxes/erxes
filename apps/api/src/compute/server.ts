import { once } from 'node:events';
import { createServer, type IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { deserialize } from 'node:v8';
import type { Logger } from 'pino';
import { type WebSocket, WebSocketServer } from 'ws';
import { z } from 'zod';
import { workerGate } from '../lib/workers';
import {
  ANSWERED,
  frameOf,
  type FromRunner,
  Job,
  JOBS_PATH,
  jsonOf,
  MAX_FRAME_BYTES,
  UNANSWERED,
} from './protocol';
import { runThread } from './thread';
import { isWorkerName, type WorkerName, WORKERS } from './workers';

/** Past the longest job, for one whose API went away without closing its socket. */
const MAX_JOB_MS = 5 * 60_000;

/**
 * How long a job waits for a slot. An API sends its next job the moment it has an answer, which
 * can be before the job that answered has closed here.
 */
const SLOT_WAIT_MS = 2000;

const workerAt = (path = '') => {
  const name = path.startsWith(JOBS_PATH) ? path.slice(JOBS_PATH.length) : '';

  return isWorkerName(name) ? name : null;
};

const refuse = (socket: Duplex, status: string) =>
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);

const runJob = async (socket: WebSocket, worker: WorkerName, log: Logger) => {
  const started = Date.now();
  const gone = new AbortController();

  const closed = new Promise<number>((resolve) => {
    socket.once('close', (code) => {
      gone.abort();
      resolve(code);
    });
  });

  const signal = AbortSignal.any([gone.signal, AbortSignal.timeout(MAX_JOB_MS)]);
  const first = z.tuple([z.instanceof(Buffer), z.literal(true)]);
  const [frame] = first.parse(await once(socket, 'message', { signal }));
  const { data, heapMb } = Job.parse(deserialize(frame));
  const send = (message: FromRunner) => socket.send(frameOf(message));
  const thread: { reply?: (message: unknown) => void } = {};

  socket.on('message', (raw) => thread.reply?.(jsonOf(raw)));

  const { ended, busyMs } = await runThread<never>(
    WORKERS[worker],
    { data, heapMb, signal },
    (message, reply) => {
      thread.reply = reply;
      send({ type: 'message', message });

      return undefined;
    },
  );

  if (ended !== 'answer') send({ type: ended });

  socket.close(UNANSWERED);

  const code = await closed;

  log.info(
    { worker, ended: code === ANSWERED ? 'answer' : ended, ms: Date.now() - started, busyMs },
    'job ended',
  );
};

/** The compute runner: `/health`, and a WebSocket per job, at most `maxJobs` at once. */
export const createRunner = ({ maxJobs, log }: { maxJobs: number; log: Logger }) => {
  const gate = workerGate(maxJobs, maxJobs);

  const sockets = new WebSocketServer({
    noServer: true,
    clientTracking: false,
    maxPayload: MAX_FRAME_BYTES,
    perMessageDeflate: false,
  });

  const server = createServer((req, res) => {
    res.writeHead(req.url === '/health' ? 200 : 404).end();
  });

  const take = async (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const worker = workerAt(req.url);

    if (!worker) {
      refuse(socket, '404 Not Found');

      return;
    }

    if ((await gate.acquire(AbortSignal.timeout(SLOT_WAIT_MS))) !== 'granted') {
      log.warn({ worker, maxJobs }, 'job refused: the runner is full');
      refuse(socket, '503 Service Unavailable');

      return;
    }

    const job: { run?: Promise<void> } = {};

    // Calls back before it returns, or not at all when the API has left or isn't speaking WebSocket.
    sockets.handleUpgrade(req, socket, head, (client) => {
      client.on('error', (error) => log.warn({ err: error, worker }, 'a job connection failed'));
      job.run = runJob(client, worker, log).catch((error: unknown) => {
        log.warn({ err: error, worker }, 'a job could not run');
        client.terminate();
      });
    });

    await job.run;
    gate.release();
  };

  server.on('upgrade', (req, socket, head) => {
    socket.on('error', (error) => log.warn({ err: error }, 'a job connection failed'));
    void take(req, socket, head);
  });

  return server;
};
