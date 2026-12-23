import { z } from 'zod';
import { type AgentToolCall, agentTool } from '~/modules/agents/tool';
import type { FileAccessMember, FileAccessScope } from '~/modules/apiTools/fileAccess';
import { createWorkspace } from './workspace.service';

export type WorkspaceToolScope = Omit<FileAccessScope, 'caller'> & {
  caller: (call: AgentToolCall) => Promise<FileAccessMember | null>;
};

const workspaceFor = (scope: WorkspaceToolScope, call: AgentToolCall) =>
  createWorkspace({ ...scope, caller: () => scope.caller(call) }, call.api, call.context);

const Path = z.string().trim().min(1).max(200);

export const workspaceTools = (scope: WorkspaceToolScope) => [
  agentTool({
    name: 'listWorkspace',
    description:
      'List files saved in this thread workspace (shared across turns and subagents) and those people uploaded to your Files for every chat. Pass an optional folder prefix such as "analysis/".',
    input: z.object({
      prefix: z.string().trim().max(200).optional(),
    }),
    execute: ({ prefix }, call) => workspaceFor(scope, call).list(prefix),
  }),
  agentTool({
    name: 'writeWorkspace',
    description:
      'Save a UTF-8 text file (notes, JSON, CSV, Markdown, A2UI report) into this thread workspace so later turns, runCode, createArtifact, or subagents can read it.',
    input: z.object({
      path: Path.describe('Relative path such as "notes/plan.md" or "analysis/summary.json"'),
      content: z.string().max(1_000_000),
      contentType: z.string().trim().max(128).optional(),
      summary: z.string().trim().max(200).optional(),
    }),
    execute: ({ path, content, contentType, summary }, call) =>
      workspaceFor(scope, call).writeText(path, content, { contentType, summary }),
  }),
  agentTool({
    name: 'deleteWorkspace',
    description: 'Delete a file from this thread workspace by its relative path.',
    input: z.object({ path: Path }),
    execute: ({ path }, call) => workspaceFor(scope, call).remove(path),
  }),
];
