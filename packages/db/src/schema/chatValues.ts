import type { ASSISTANT_ARTIFACT_FORMATS } from '../assistantEnums';

/** Who wrote a message that came over a bridge. */
export interface ChatExternalAuthor {
  name: string;
  avatarUrl?: string;
}

/**
 * A part of an erxes page a member picked and sent: where it is (`path`), how to find it there
 * again (`locator`), its words and a picture of it (`snapshot`, a file id), so whoever opens it
 * lands on that part, and sees it even when the page has changed since.
 */
export interface ChatSection {
  id: string;
  title: string;
  /** The page's address in erxes, with its query (`/contacts?tag=vip`). */
  path: string;
  text: string;
  snapshot: string;
  width: number;
  height: number;
  /** Child positions from the page's `main` down to the part, and the label it had there. */
  locator: { steps: number[]; label: string };
}

/** A voice message's length, and how loud it is along the way (0–100), drawn as its waveform. */
export interface ChatVoice {
  seconds: number;
  wave: number[];
}

/** A file an AI employee made with its answer: a report, a CSV table or a Markdown document. */
export interface ChatArtifact {
  format: (typeof ASSISTANT_ARTIFACT_FORMATS)[number];
  title: string;
  description?: string | undefined;
  filename: string;
  content: string;
}
