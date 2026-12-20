import type { ASSISTANT_ARTIFACT_FORMATS } from '../assistantEnums';

/** Who wrote a message that came over a bridge. */
export interface ChatExternalAuthor {
  name: string;
  avatarUrl?: string;
}

/** A file an AI employee made with its answer: a report, a CSV table or a Markdown document. */
export interface ChatArtifact {
  format: (typeof ASSISTANT_ARTIFACT_FORMATS)[number];
  title: string;
  filename: string;
  content: string;
}
