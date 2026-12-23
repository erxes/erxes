import { z } from 'zod';
import { Id } from './common';

/** The most parts of the page one message points to. */
export const CHAT_SECTIONS_MAX = 3;

/** The most of a picked part's words a message keeps. */
export const CHAT_SECTION_TEXT_MAX = 2000;

/**
 * A part of an erxes page a member picked and sent: opening it goes to `path` and finds the part
 * by `locator`; `snapshot` (a file id) shows it as it was.
 */
export const ChatSection = z.object({
  id: z.string().trim().min(1).max(64),
  title: z.string().trim().min(1).max(120),
  path: z.string().trim().startsWith('/').max(2000),
  text: z.string().max(CHAT_SECTION_TEXT_MAX),
  snapshot: Id,
  width: z.int().min(1).max(20_000),
  height: z.int().min(1).max(100_000),
  locator: z.object({
    steps: z.array(z.int().min(0).max(10_000)).max(64),
    label: z.string().max(120),
  }),
});

export type ChatSection = z.infer<typeof ChatSection>;
