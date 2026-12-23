import { agentFiles } from '@erxes/core-db/schema';
import { oc } from '@orpc/contract';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { Id, isoDate } from './common';
import { COMMON_ERRORS } from './errors';

const base = oc.errors(COMMON_ERRORS);

/** The most files a list of an agent's files holds: the latest. */
export const AGENT_FILES_MAX = 1000;

const PREVIEW_KB = 256;

/** A file of an AI employee or of the member's own assistant, at its path in that agent's tree. */
export const AgentFile = createSelectSchema(agentFiles, {
  id: Id,
  fileId: Id,
  updatedAt: isoDate,
})
  .pick({
    id: true,
    path: true,
    fileId: true,
    contentType: true,
    size: true,
    summary: true,
    threadId: true,
    writtenBySubagent: true,
    updatedAt: true,
  })
  .extend({ downloadPath: z.string() });

export type AgentFile = z.infer<typeof AgentFile>;

export const AgentFileContent = z.discriminatedUnion('previewable', [
  z.object({
    previewable: z.literal(true),
    text: z.string(),
    truncated: z.boolean(),
    contentType: z.string(),
  }),
  z.object({ previewable: z.literal(false), contentType: z.string() }),
]);

export type AgentFileContent = z.infer<typeof AgentFileContent>;

/** Whose files: an AI employee's, by its team member id, or without it the member's assistant's. */
const Owner = z.object({ actsAs: Id.optional() });

export const SaveAgentFile = Owner.extend({
  path: z.string().trim().min(1).max(200),
  fileId: Id,
  summary: z.string().trim().max(200).optional(),
});

export type SaveAgentFile = z.infer<typeof SaveAgentFile>;

export const agentFilesContract = {
  files: base
    .route({
      method: 'GET',
      path: '/assistant/files',
      summary: "List an agent's files",
      description: `The files of an AI employee (actsAs, its team member id; 404 when it is not active), or without actsAs of the signed-in member's assistant, the latest ${AGENT_FILES_MAX} first. Those uploaded for every chat (threadId null) and those written in its chats, which the team shares for an AI employee; a path written more than once gives its latest file. writtenBySubagent is the title of the sub-agent that wrote the file`,
    })
    .input(Owner)
    .output(z.object({ data: z.array(AgentFile).max(AGENT_FILES_MAX) })),
  fileContent: base
    .route({
      method: 'GET',
      path: '/assistant/files/{id}/content',
      summary: "Read an agent's file",
      description: `The text of one of the files, its first ${PREVIEW_KB} KB (truncated when there is more); previewable is false for a file that is not UTF-8 text, such as a picture or a spreadsheet`,
    })
    .input(z.object({ id: Id }))
    .output(AgentFileContent),
  saveFile: base
    .route({
      method: 'POST',
      path: '/assistant/files',
      summary: 'Give an agent a file',
      description:
        'Keep a file you uploaded (fileId) at a path of an AI employee (actsAs) or of your assistant, where it and its sub-agents read it in every chat. It replaces the file uploaded at that path before. A file uploaded with agentFile is deleted once no agent has it; any other stays, for whatever else uses it. 404 when the file is not a ready upload of yours, 400 INVALID_INPUT for a path that is not relative',
    })
    .input(SaveAgentFile)
    .output(AgentFile),
  deleteFile: base
    .route({
      method: 'DELETE',
      path: '/assistant/files/{id}',
      summary: "Delete an agent's file",
      description:
        'Delete one of the files; the agent can no longer read it. What it holds goes too when the agent wrote it or it was uploaded with agentFile, and stays for whatever else uses it otherwise',
    })
    .input(z.object({ id: Id }))
    .output(z.object({ ok: z.literal(true) })),
};
