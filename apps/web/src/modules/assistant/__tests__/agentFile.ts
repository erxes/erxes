import type { AgentFile } from '@erxes/core-contract';

export const LONG_AGO = '2026-01-05T08:00:00.000Z';

/** A file an agent holds at `path`, as core lists it: old, and uploaded for every chat. */
export const agentFileAt = (path: string, over: Partial<AgentFile> = {}): AgentFile => ({
  id: `file:${path}`,
  path,
  fileId: `stored:${path}`,
  contentType: 'text/plain',
  size: 2048,
  summary: null,
  threadId: null,
  writtenBySubagent: null,
  updatedAt: LONG_AGO,
  downloadPath: `/core/v1/files/stored/download?name=${encodeURIComponent(path)}`,
  ...over,
});
