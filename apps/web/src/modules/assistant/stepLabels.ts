import type { TFunction } from 'i18next';
import { z } from 'zod';
import type { Step, TranscriptRow } from './transcriptRows';

export type ActivityRow = Extract<TranscriptRow, { kind: 'thinking' | 'steps' }>;

type Status = Step['status'];

const HEADING = /^\s*\*\*(.+?)\*\*\s*$/gm;

const SENTENCE = /^(.+?[.!?])(?:\s|$)/;

const Titled = z.object({ title: z.string() });

export const intentsOf = (thought: string) => {
  const headings = [...thought.matchAll(HEADING)].flatMap((match) =>
    match[1] ? [match[1].trim()] : [],
  );

  if (headings.length) return headings;

  const first = thought.trim().split('\n')[0]?.trim() ?? '';

  return first ? [SENTENCE.exec(first)?.[1] ?? first] : [];
};

const sentenceCase = (words: string) =>
  words
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .trim()
    .toLowerCase()
    .replace(/^./, (letter) => letter.toUpperCase());

const procedureLabel = (procedure: string) => {
  const [group, ...verb] = procedure.split('.');

  return verb.length && group ? `${sentenceCase(verb.join(' '))} ${group}` : procedure;
};

export const domainOf = (url: string | null) =>
  (url && URL.parse(url)?.hostname.replace(/^www\./, '')) || null;

export const searchLabel = (running: boolean, t: TFunction<'assistant'>) =>
  running
    ? t('step.searching', 'Looking up how to do it')
    : t('step.search', 'Looked up how to do it');

const byStatus = (status: Status, labels: Record<Status, string>) => labels[status];

const artifactLabel = (step: Step, t: TFunction<'assistant'>) => {
  const title = Titled.safeParse(step.input).data?.title ?? '';

  return byStatus(step.status, {
    running: t('step.artifact', 'Creating “{{title}}”', { title }),
    done: t('step.artifact-done', 'Created “{{title}}”', { title }),
    failed: t('step.artifact-failed', 'Could not create “{{title}}”', { title }),
  });
};

const webSearchLabel = (step: Step, t: TFunction<'assistant'>) =>
  byStatus(step.status, {
    running: t('step.web-searching', 'Searching the web'),
    done: step.query
      ? t('step.web-searched', 'Searched “{{query}}”', { query: step.query })
      : t('step.web-searched-any', 'Searched the web'),
    failed: t('step.web-search-failed', 'Web search failed'),
  });

const readPageLabel = (step: Step, t: TFunction<'assistant'>) => {
  const domain = domainOf(step.url) ?? t('step.page', 'a page');

  return byStatus(step.status, {
    running: t('step.page-reading', 'Reading {{domain}}', { domain }),
    done: t('step.page-read', 'Read {{domain}}', { domain }),
    failed: t('step.page-failed', 'Could not read {{domain}}', { domain }),
  });
};

const skillLabel = (step: Step, t: TFunction<'assistant'>) =>
  byStatus(step.status, {
    running: t('step.skill-reading', 'Reading the {{name}} skill', { name: step.name }),
    done: t('step.skill', 'Read the {{name}} skill', { name: step.name }),
    failed: t('step.skill-failed', 'Could not read the {{name}} skill', { name: step.name }),
  });

const MIND: Record<string, (t: TFunction<'assistant'>, name: string) => Record<Status, string>> = {
  remember: (t, name) => ({
    running: t('step.remembering', 'Remembering…'),
    done: t('step.remembered', 'Remembered {{name}}', { name }),
    failed: t('step.remember-failed', 'Could not remember {{name}}', { name }),
  }),
  forget: (t, name) => ({
    running: t('step.forgetting', 'Forgetting…'),
    done: t('step.forgot', 'Forgot {{name}}', { name }),
    failed: t('step.forget-failed', 'Could not forget {{name}}', { name }),
  }),
  saveSkill: (t, name) => ({
    running: t('step.skill-saving', 'Saving skill…'),
    done: t('step.skill-saved', 'Saved skill {{name}}', { name }),
    failed: t('step.skill-save-failed', 'Could not save skill {{name}}', { name }),
  }),
  removeSkill: (t, name) => ({
    running: t('step.skill-removing', 'Removing skill…'),
    done: t('step.skill-removed', 'Removed skill {{name}}', { name }),
    failed: t('step.skill-remove-failed', 'Could not remove skill {{name}}', { name }),
  }),
};

const Noted = z.object({ content: z.string() }).or(z.object({ description: z.string() }));

export const stepNote = (step: Step) => {
  const noted = MIND[step.tool] ? Noted.safeParse(step.input).data : undefined;

  if (!noted) return null;

  return 'content' in noted ? noted.content : noted.description;
};

const FIXED: Record<string, (t: TFunction<'assistant'>) => Record<Status, string>> = {
  listConnectable: (t) => ({
    running: t('step.connectable-running', 'Checking what can connect'),
    done: t('step.connectable', 'Checked what can connect'),
    failed: t('step.connectable-failed', 'Could not check what can connect'),
  }),
  checkMcpServer: (t) => ({
    running: t('step.server-check-running', 'Testing the connection'),
    done: t('step.server-check', 'Tested the connection'),
    failed: t('step.server-check-failed', 'Could not test the connection'),
  }),
  runCode: (t) => ({
    running: t('step.code-running', 'Running a program'),
    done: t('step.code-done', 'Ran a program'),
    failed: t('step.code-failed', 'The program failed'),
  }),
  runSubagent: (t) => ({
    running: t('step.subagent-running', 'Running a delegated task'),
    done: t('step.subagent-done', 'Finished a delegated task'),
    failed: t('step.subagent-failed', 'The delegated task failed'),
  }),
  listWorkspace: (t) => ({
    running: t('step.workspace-list-running', 'Listing workspace files'),
    done: t('step.workspace-list-done', 'Listed workspace files'),
    failed: t('step.workspace-list-failed', 'Could not list workspace files'),
  }),
  writeWorkspace: (t) => ({
    running: t('step.workspace-write-running', 'Saving a workspace file'),
    done: t('step.workspace-write-done', 'Saved a workspace file'),
    failed: t('step.workspace-write-failed', 'Could not save the workspace file'),
  }),
  deleteWorkspace: (t) => ({
    running: t('step.workspace-delete-running', 'Deleting a workspace file'),
    done: t('step.workspace-delete-done', 'Deleted a workspace file'),
    failed: t('step.workspace-delete-failed', 'Could not delete the workspace file'),
  }),
  readFile: (t) => ({
    running: t('step.read-file-running', 'Reading a file'),
    done: t('step.read-file-done', 'Read a file'),
    failed: t('step.read-file-failed', 'Could not read the file'),
  }),
  updatePlan: (t) => ({
    running: t('step.plan-running', 'Updating the plan'),
    done: t('step.plan-done', 'Updated the plan'),
    failed: t('step.plan-failed', 'Could not update the plan'),
  }),
  setThinking: (t) => ({
    running: t('step.thinking-running', 'Adjusting reasoning effort'),
    done: t('step.thinking-done', 'Adjusted reasoning effort'),
    failed: t('step.thinking-failed', 'Could not adjust reasoning effort'),
  }),
  reportSteps: (t) => ({
    running: t('step.plan-running', 'Updating the plan'),
    done: t('step.plan-done', 'Updated the plan'),
    failed: t('step.plan-failed', 'Could not update the plan'),
  }),
  askTeam: (t) => ({
    running: t('step.ask-running', 'Asking the team'),
    done: t('step.ask-done', 'Asked the team'),
    failed: t('step.ask-failed', 'Could not ask the team'),
  }),
  searchMemory: (t) => ({
    running: t('step.memory-search-running', 'Searching its memory'),
    done: t('step.memory-search-done', 'Searched its memory'),
    failed: t('step.memory-search-failed', 'Could not search its memory'),
  }),
  finishWork: (t) => ({
    running: t('step.finish-running', 'Finishing up'),
    done: t('step.finish-done', 'Finished the work'),
    failed: t('step.finish-failed', 'Could not finish the work'),
  }),
};

const callLabel = (step: Step, t: TFunction<'assistant'>) => {
  const name = step.title ?? (step.mcp ? sentenceCase(step.mcp.tool) : procedureLabel(step.name));

  return step.status === 'failed' ? t('step.failed', 'Could not: {{name}}', { name }) : name;
};

export const stepLabel = (step: Step, t: TFunction<'assistant'>) => {
  if ((step.tool === 'runCode' || step.tool === 'runSubagent') && step.title) {
    return callLabel(step, t);
  }

  const fixed = FIXED[step.tool];

  if (fixed) return byStatus(step.status, fixed(t));

  const mind = MIND[step.tool];

  if (mind) return byStatus(step.status, mind(t, step.name));

  switch (step.tool) {
    case 'searchApi':
      return searchLabel(step.status === 'running', t);
    case 'webSearch':
      return webSearchLabel(step, t);
    case 'readWebPage':
      return readPageLabel(step, t);
    case 'createArtifact':
      return artifactLabel(step, t);
    case 'loadSkill':
      return skillLabel(step, t);
    case 'callApi':
      return callLabel(step, t);
    default: {
      const name = sentenceCase(step.tool);

      return step.status === 'failed' ? t('step.failed', 'Could not: {{name}}', { name }) : name;
    }
  }
};

const labelOf = (row: ActivityRow, t: TFunction<'assistant'>) => {
  if (row.kind === 'thinking') return intentsOf(row.text).at(-1);

  const step = row.steps.at(-1);

  if (!step || step.name === 'callApi') return undefined;

  if (step.tool === 'runCode' || step.tool === 'runSubagent') return step.title ?? undefined;

  return stepLabel({ ...step, status: 'running' }, t);
};

export const liveLabel = (rows: ActivityRow[], t: TFunction<'assistant'>) =>
  rows
    .toReversed()
    .map((row) => labelOf(row, t))
    .find(Boolean) ?? t('working', 'Working on it…');
