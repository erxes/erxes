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
  action('hr.leave.approve', 'Approve leave', [
    { key: 'leaveId', label: 'Leave', type: 'plugin_record', required: true },
    { key: 'note', label: 'Note', type: 'text', required: false },
  ]),
];

const context = { actions, events: [], fields: [] };

describe('a step’s line on its card', () => {
  it('leaves out the ids of plugin records', () => {
    const line = describeStep(
      {
        id: 'x',
        type: 'action',
        action: 'hr.leave.approve',
        input: { leaveId: 'leave-3', note: 'Approved' },
      },
      context,
    );

    expect(line.detail).toBe('Note: Approved');
  });

  it('names a chosen option by its label: the loyalty programme, not its id', () => {
    const givePoints = action('core.loyalty.give_points', 'Give loyalty points', [
      {
        key: 'programId',
        label: 'Programme',
        type: 'select',
        required: true,
        options: [
          { value: 'prog-1', label: 'Bonus points' },
          { value: 'prog-2', label: 'Gold club' },
        ],
      },
      { key: 'points', label: 'Points', type: 'number', required: true },
    ]);

    const line = describeStep(
      {
        id: 'give',
        type: 'action',
        action: 'core.loyalty.give_points',
        input: { programId: 'prog-2', points: 150 },
      },
      { ...context, actions: [givePoints] },
    );

    expect(line).toEqual({
      title: 'Give loyalty points',
      detail: 'Programme: Gold club · Points: 150',
    });
  });

  it('shows an AI employee step by its goal, never the employee’s id', () => {
    const line = describeStep(
      { id: 'ai', type: 'ai', agentId: 'agent-17', goal: 'Weekly report' },
      context,
    );

    expect(line).toEqual({ title: 'Weekly report', detail: 'AI employee' });
  });

  it('falls back to AI employee when the optional goal is blank', () => {
    const line = describeStep({ id: 'ai', type: 'ai', agentId: 'agent-17', goal: '' }, context);

    expect(line).toEqual({ title: 'AI employee', detail: 'AI employee' });
  });
});
