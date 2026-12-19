import { serialize } from 'node:v8';
import { WebSocket } from 'ws';
import { ANSWERED, FromRunner, JOBS_PATH, jsonOf, MAX_FRAME_BYTES } from './protocol';
import type { AnswerOf, ThreadEnd, WorkerJob } from './thread';
import type { WorkerName } from './workers';

const CONNECT_TIMEOUT_MS = 5000;

/** `busy`: the runner didn't take the job, so nothing ran and trying again repeats nothing. */
export type RemoteEnd<T> = ThreadEnd<T> | { ended: 'busy'; error: Error };

/** Runs a worker in the compute runner at `url`, as `runThread` runs it here. */
export const runRemote = <T>(
  url: string,
  worker: WorkerName,
  { data, heapMb, signal }: WorkerJob,
  answerOf: AnswerOf<T>,
) =>
  new Promise<RemoteEnd<T>>((resolve) => {
    if (signal.aborted) {
      resolve({ ended: 'aborted' });

      return;
    }

    const socket = new WebSocket(new URL(`${JOBS_PATH}${worker}`, url), {
      handshakeTimeout: CONNECT_TIMEOUT_MS,
      maxPayload: MAX_FRAME_BYTES,
      perMessageDeflate: false,
    });

    const job = { started: false, settled: false };

    const finish = (end: RemoteEnd<T>) => {
      if (job.settled) return;

      job.settled = true;
      signal.removeEventListener('abort', abort);

      if (end.ended === 'answer') socket.close(ANSWERED);
      else socket.terminate();

      resolve(end);
    };

    const abort = () => finish({ ended: 'aborted' });

    const reply = (message: unknown) => {
      if (!job.settled) socket.send(JSON.stringify(message));
    };

    signal.addEventListener('abort', abort, { once: true });
    socket.on('open', () => {
      job.started = true;
      socket.send(serialize({ data, heapMb }));
    });
    socket.on('message', (raw) => {
      if (job.settled) return;

      const frame = FromRunner.safeParse(jsonOf(raw));

      if (!frame.success) {
        finish({ ended: 'failed', error: frame.error });

        return;
      }

      if (frame.data.type !== 'message') {
        finish({ ended: frame.data.type });

        return;
      }

      const answer = answerOf(frame.data.message, reply);

      if (answer !== undefined) finish({ ended: 'answer', answer });
    });
    socket.on('error', (error) => finish({ ended: job.started ? 'failed' : 'busy', error }));
    socket.on('close', () =>
      finish({ ended: 'failed', error: new Error('The compute runner dropped the job') }),
    );
  });
