import type { APIRequestContext } from '@playwright/test';
import type { coreClient } from './fixtures';

export const hire = async (api: ReturnType<typeof coreClient>, name: string) => {
  const agent = await api.agents.create({
    name,
    instructions: 'Check new leads each morning and flag the ones to call first.',
    inTeam: true,
    avatarBody: 'squircle',
    avatarColor: 'blue',
    avatarExpression: 'attentive',
  });

  if (!agent.userId) throw new Error('Missing employee team member');

  return { id: agent.id, userId: agent.userId };
};

export const pastSession = (
  api: ReturnType<typeof coreClient>,
  actsAs: string,
  text = 'Hello there',
) =>
  api.assistant.send({
    actsAs,
    provider: 'kimi',
    model: 'kimi-k3',
    message: { parts: [{ type: 'text', text }] },
  });

/** Uploads a Markdown file to the employee's Files, without the page. */
export const giveFile = async (
  api: ReturnType<typeof coreClient>,
  request: APIRequestContext,
  { actsAs, path, body }: { actsAs: string; path: string; body: string },
) => {
  const data = Buffer.from(body);

  const { file, upload } = await api.files.createUpload({
    name: path,
    contentType: 'text/markdown',
    size: data.length,
    agentFile: true,
  });

  await request.put(upload.url, { headers: upload.headers, data });
  await api.files.complete({ id: file.id });

  return api.assistant.saveFile({ actsAs, path, fileId: file.id });
};
