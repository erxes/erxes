import type { AssistantArtifact, AssistantMessagePart } from '@erxes/core-contract';
import { fileDownloadUrl } from '~/lib/files';
import { csvRows } from './artifacts/csvRows';
import { sizeLabel, typeLabel } from './attachments';
import { attachmentsOf } from './MessageAttachments';
import { senderOf } from './sharedChat';
import { userText } from './messageWords';
import type { TranscriptMessage, TranscriptRow } from './transcriptRows';
import { withoutUi } from './ui/blocks';

const cell = (text: string) => text.replaceAll('|', '\\|').replaceAll('\n', ' ');

const markdownTable = (csv: string) => {
  const [head, ...body] = csvRows(csv);

  if (!head) return '';

  return [head, head.map(() => '---'), ...body]
    .map((row) => `| ${row.map(cell).join(' | ')} |`)
    .join('\n');
};

const BACKTICKS = /`+/g;

/** Source as a code block, in a fence longer than any run of backticks inside it. */
const fenced = (source: string, language = '') => {
  const runs = Array.from(source.matchAll(BACKTICKS), ([run]) => run.length);
  const fence = '`'.repeat(Math.max(2, ...runs) + 1);

  return `${fence}${language}\n${source.trim()}\n${fence}`;
};

const artifactBlock = (artifact: AssistantArtifact) => {
  const content = {
    markdown: () => artifact.content.trim(),
    csv: () => markdownTable(artifact.content),
    html: () => fenced(artifact.content, 'html'),
    report: () => fenced(artifact.content),
  }[artifact.format]();

  return `### ${artifact.title}\n\n${content}`;
};

const userBlocks = (parts: AssistantMessagePart[], origin: string) => {
  const text = userText(parts);
  const { files, selections } = attachmentsOf(parts);

  const attachments = [
    ...files.map(
      (file) =>
        `- [${file.name}](${origin}${fileDownloadUrl(file.id)}) (${typeLabel(file)} · ${sizeLabel(file.size)})`,
    ),
    ...selections.map((selection) => `- Page selection: ${selection.title} (${selection.path})`),
  ];

  return [...(text ? [text] : []), ...(attachments.length ? [attachments.join('\n')] : [])];
};

const replyBlocks = (rows: TranscriptRow[]) =>
  rows.flatMap((row) => {
    if (row.kind === 'text') return [withoutUi(row.text, '_(interactive view)_')];

    return row.kind === 'artifact' ? [artifactBlock(row.artifact)] : [];
  });

export const threadMarkdown = (title: string, messages: TranscriptMessage[], origin: string) =>
  [
    `# ${title}`,
    ...messages.flatMap((message) =>
      message.role === 'user'
        ? [`## ${senderOf(message.parts)?.name ?? 'You'}`, ...userBlocks(message.parts, origin)]
        : ['## Assistant', ...replyBlocks(message.rows)],
    ),
  ]
    .map((block) => `${block}\n`)
    .join('\n');
