import { EventSourceParserStream, type EventSourceMessage } from 'eventsource-parser/stream';
import { vi } from 'vite-plus/test';
import { z } from 'zod';
import { liveHub } from '~/modules/live/hub';
import { testDatabaseUrl } from './db';

/** Listens on the throwaway database (Supabase: the session pooler on 5432). */
export const startLive = async () => {
  const url = new URL(testDatabaseUrl());

  if (url.port === '6543') url.port = '5432';

  liveHub.start(url.toString());
  await vi.waitFor(
    () => {
      if (!liveHub.connected) throw new Error('the live hub has not connected');
    },
    { timeout: 10_000, interval: 100 },
  );
};

const Changed = z.object({ topics: z.array(z.string()) });

const topicsOf = (message: EventSourceMessage) => Changed.parse(JSON.parse(message.data)).topics;

export const heard = (events: EventSourceMessage[]) =>
  events.filter((message) => message.event === 'changed').flatMap(topicsOf);

export const of = (events: EventSourceMessage[], type: string) =>
  events.filter((message) => message.event === type);

/** Collects the Server-Sent Events of `GET url` until closed. */
export const openStream = async (url: string, headers: Record<string, string>) => {
  const controller = new AbortController();
  const response = await fetch(url, { headers, signal: controller.signal });
  const events: EventSourceMessage[] = [];

  if (!response.body) throw new Error('the stream has no body');

  const reading = response.body
    .pipeThrough(new TextDecoderStream())
    .pipeThrough(new EventSourceParserStream())
    .pipeTo(new WritableStream({ write: (message) => void events.push(message) }))
    .catch((error: unknown) => {
      if (!controller.signal.aborted) throw error;
    });

  return {
    status: response.status,
    events,
    /** Settles when the server ends the stream. */
    ended: reading,
    /** The first event of this type, waiting up to 8 s for it. */
    next: (type: string, match: (message: EventSourceMessage) => boolean = () => true) =>
      vi.waitFor(
        () => {
          const found = of(events, type).find(match);

          if (!found) throw new Error(`no ${type} event yet`);

          return found;
        },
        { timeout: 8000, interval: 50 },
      ),
    hears: (topic: string) =>
      vi.waitFor(
        () => {
          if (!heard(events).includes(topic)) throw new Error(`${topic} has not changed yet`);
        },
        { timeout: 8000, interval: 50 },
      ),
    close: async () => {
      controller.abort();
      await reading;
    },
  };
};
