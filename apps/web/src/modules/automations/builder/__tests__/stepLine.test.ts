import type { ActionInfo } from '@erxes/core-contract';
import { describe, expect, it } from 'vite-plus/test';
import { describeStep } from '../flowText';

const action = (type: string, label: string, fields: ActionInfo['fields']): ActionInfo => ({
  type,
  label,
  description: null,
  source: 'core',
  integration: null,
  integrationName: null,
  subject: null,
  fields,
  outputs: [],
});

const actions = [
  action('core.assistant.ask', 'Ask an agent', [
    { key: 'agentId', label: 'Agent', type: 'team_agent', required: true },
    { key: 'prompt', label: 'Task', type: 'longtext', required: true },
  ]),
  action('hr.leave.approve', 'Approve leave', [
    { key: 'leaveId', label: 'Leave', type: 'plugin_record', required: true },
    { key: 'note', label: 'Note', type: 'text', required: false },
  ]),
];

const lineOf = (type: string, input: Record<string, unknown>) =>
  describeStep(
    { id: 'x', type: 'action', action: type, input },
    { actions, events: [], fields: [] },
  ).detail;

describe('a step’s line on its card', () => {
  it('leaves out the ids of agents and plugin records', () => {
    expect(lineOf('core.assistant.ask', { agentId: 'agent-17', prompt: 'Weekly report' })).toBe(
      'Task: Weekly report',
    );
    expect(lineOf('hr.leave.approve', { leaveId: 'leave-3', note: 'Approved' })).toBe(
      'Note: Approved',
    );
  });
});
