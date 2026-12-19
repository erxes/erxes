import { Worker } from 'node:worker_threads';

const YOUNG_HEAP_MB = 16;

export interface WorkerJob {
  data: unknown;
  heapMb: number;
  signal: AbortSignal;
}

/** Reads a worker's message: an answer ends the job, undefined waits for the next message. */
export type AnswerOf<T> = (message: unknown, reply: (message: unknown) => void) => T | undefined;

export type ThreadEnd<T> =
  | { ended: 'answer'; answer: T }
  | { ended: 'aborted' }
  | { ended: 'out-of-memory' }
  | { ended: 'failed'; error?: unknown };

/** Runs a worker in a thread of this process; `busyMs` is how long it computed, waiting left out. */
export const runThread = <T>(
  file: URL,
  { data, heapMb, signal }: WorkerJob,
  answerOf: AnswerOf<T>,
) =>
  new Promise<ThreadEnd<T> & { busyMs: number }>((resolve) => {
    if (signal.aborted) {
      resolve({ ended: 'aborted', busyMs: 0 });

      return;
    }

    const worker = new Worker(file, {
      workerData: data,
      execArgv: [],
      resourceLimits: { maxOldGenerationSizeMb: heapMb, maxYoungGenerationSizeMb: YOUNG_HEAP_MB },
    });

    let settled = false;

    const finish = (end: ThreadEnd<T>) => {
      if (settled) return;

      settled = true;
      signal.removeEventListener('abort', abort);

      const busyMs = Math.round(worker.performance.eventLoopUtilization().active);

      void worker.terminate();
      resolve({ ...end, busyMs });
    };

    const abort = () => finish({ ended: 'aborted' });

    const reply = (message: unknown) => {
      if (!settled) worker.postMessage(message, []);
    };

    signal.addEventListener('abort', abort, { once: true });
    worker.on('message', (message: unknown) => {
      const answer = answerOf(message, reply);

      if (answer !== undefined) finish({ ended: 'answer', answer });
    });
    worker.once('error', (error: Error & { code?: string }) =>
      finish(
        error.code === 'ERR_WORKER_OUT_OF_MEMORY'
          ? { ended: 'out-of-memory' }
          : { ended: 'failed', error },
      ),
    );
    worker.once('exit', () => finish({ ended: 'failed' }));
  });
