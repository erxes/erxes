import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import assistant from '~/i18n/locales/en/assistant.json';
import { stepLabel, stepNote } from '../stepLabels';
import type { Step } from '../transcriptRows';

const STATUSES = ['running', 'done', 'failed'] as const;

const step = (status: Step['status'], fields: Partial<Step> = {}): Step => ({
  key: 'k1',
  tool: 'listConnectable',
  name: 'listConnectable',
  title: null,
  query: null,
  url: null,
  mcp: null,
  conversationId: null,
  status,
  input: {},
  output: null,
  error: null,
  at: null,
  ...fields,
});

describe('step labels', () => {
  const i18n = createInstance();

  beforeAll(async () => {
    await i18n.init({ lng: 'en', ns: ['assistant'], resources: { en: { assistant } } });
  });

  const labels = (fields: Partial<Step>) => {
    const t = i18n.getFixedT('en', 'assistant');

    return STATUSES.map((status) => stepLabel(step(status, fields), t));
  };

  it('says it is checking, has checked, or could not check what can connect', () => {
    expect(labels({})).toEqual([
      'Checking what can connect',
      'Checked what can connect',
      'Could not check what can connect',
    ]);
  });

  it('names the web search by its query', () => {
    expect(labels({ tool: 'webSearch', name: 'webSearch', query: 'naadam 2026' })).toEqual([
      'Searching the web',
      'Searched “naadam 2026”',
      'Web search failed',
    ]);
  });

  it('names the page it reads by its domain', () => {
    expect(
      labels({ tool: 'readWebPage', name: 'readWebPage', url: 'https://www.visit.mn/naadam' }),
    ).toEqual(['Reading visit.mn', 'Read visit.mn', 'Could not read visit.mn']);
  });

  it('reads an MCP tool as words, without the mcp: name', () => {
    const mcp = {
      tool: 'callApi',
      name: 'mcp:zernio:create_post',
      mcp: { slug: 'zernio', tool: 'create_post' },
    };

    expect(labels(mcp)).toEqual(['Create post', 'Create post', 'Could not: Create post']);
  });

  it('keeps the title the assistant gave a call, and reads a procedure otherwise', () => {
    expect(labels({ tool: 'callApi', name: 'customers.update', title: 'Tag Anna VIP' })[1]).toBe(
      'Tag Anna VIP',
    );
    expect(labels({ tool: 'callApi', name: 'customers.list' })[1]).toBe('List customers');
  });

  it('gives every work tool a plain label for each state', () => {
    expect(labels({ tool: 'reportSteps', name: 'reportSteps' })).toEqual([
      'Updating the plan',
      'Updated the plan',
      'Could not update the plan',
    ]);
    expect(labels({ tool: 'askTeam', name: 'askTeam' })).toEqual([
      'Asking the team',
      'Asked the team',
      'Could not ask the team',
    ]);
    expect(labels({ tool: 'finishWork', name: 'finishWork' })).toEqual([
      'Finishing up',
      'Finished the work',
      'Could not finish the work',
    ]);
    expect(labels({ tool: 'loadSkill', name: 'pricing' })).toEqual([
      'Reading the pricing skill',
      'Read the pricing skill',
      'Could not read the pricing skill',
    ]);
    expect(
      labels({ tool: 'createArtifact', name: 'createArtifact', input: { title: 'Q3' } }),
    ).toEqual(['Creating “Q3”', 'Created “Q3”', 'Could not create “Q3”']);
  });

  it('says what it remembered, forgot, saved or removed, and shows the fact or skill', () => {
    expect(labels({ tool: 'remember', name: 'currency' })).toEqual([
      'Remembering…',
      'Remembered currency',
      'Could not remember currency',
    ]);
    expect(labels({ tool: 'forget', name: 'currency' })).toEqual([
      'Forgetting…',
      'Forgot currency',
      'Could not forget currency',
    ]);
    expect(labels({ tool: 'saveSkill', name: 'weekly' })).toEqual([
      'Saving skill…',
      'Saved skill weekly',
      'Could not save skill weekly',
    ]);
    expect(labels({ tool: 'removeSkill', name: 'weekly' })).toEqual([
      'Removing skill…',
      'Removed skill weekly',
      'Could not remove skill weekly',
    ]);
    expect(
      stepNote(step('done', { tool: 'remember', input: { key: 'c', content: 'Quote in MNT' } })),
    ).toBe('Quote in MNT');
    expect(
      stepNote(
        step('done', { tool: 'saveSkill', input: { name: 'w', description: 'Sum the week' } }),
      ),
    ).toBe('Sum the week');
    expect(stepNote(step('done', { tool: 'webSearch', input: { content: 'x' } }))).toBeNull();
  });

  it('tells a hand-off waiting for the member from one that was sent', () => {
    const handOff = { tool: 'delegateTask', name: 'delegateTask' };

    expect(labels(handOff)).toEqual([
      'Handing off the work',
      'Handed off the work',
      'Could not hand off the work',
    ]);
    expect(labels({ ...handOff, output: { ok: false, needsConfirmation: true } })[1]).toBe(
      'Prepared the hand-off',
    );
  });

  it('gives workspace and delegated task steps plain labels and honors subagent titles', () => {
    expect(labels({ tool: 'runSubagent', name: 'runSubagent', title: 'Audit invoices' })).toEqual([
      'Audit invoices',
      'Audit invoices',
      'Could not: Audit invoices',
    ]);
    expect(labels({ tool: 'runSubagent', name: 'runSubagent' })).toEqual([
      'Running a delegated task',
      'Finished a delegated task',
      'The delegated task failed',
    ]);
    expect(labels({ tool: 'writeWorkspace', name: 'writeWorkspace' })).toEqual([
      'Saving a workspace file',
      'Saved a workspace file',
      'Could not save the workspace file',
    ]);
    expect(labels({ tool: 'listWorkspace', name: 'listWorkspace' })).toEqual([
      'Listing workspace files',
      'Listed workspace files',
      'Could not list workspace files',
    ]);
    expect(labels({ tool: 'deleteWorkspace', name: 'deleteWorkspace' })).toEqual([
      'Deleting a workspace file',
      'Deleted a workspace file',
      'Could not delete the workspace file',
    ]);
    expect(labels({ tool: 'readFile', name: 'readFile' })).toEqual([
      'Reading a file',
      'Read a file',
      'Could not read the file',
    ]);
  });
});
