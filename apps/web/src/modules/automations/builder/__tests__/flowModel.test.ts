import type { ActionInfo, AutomationStep } from '@erxes/core-contract';
import { describe, expect, it } from 'vite-plus/test';
import { offeredHere } from '~/modules/assistant/providers';
import { countSteps, flowProblems, stepOutputFields } from '../flowChecks';
import {
  actionDefaults,
  armsOf,
  cloneStep,
  findStep,
  insertStep,
  locate,
  moveStep,
  removeStep,
  replaceStep,
} from '../flowModel';
import { describeConditions, describeStep } from '../flowText';

const selfHosted = (provider: string) => offeredHere(provider, false);

const wait: AutomationStep = {
  id: 'w',
  type: 'wait_for',
  event: 'core.customer.updated',
  amount: 3,
  unit: 'days',
};

const branch: AutomationStep = {
  id: 'b',
  type: 'branch',
  conditions: {
    match: 'all',
    rules: [{ path: 'steps.w.output.matched', op: 'eq', value: false }],
  },
  then: [{ id: 'n', type: 'action', action: 'core.notification.send', input: { title: 'Ping' } }],
  else: [],
};

const flow: AutomationStep[] = [
  { id: 'a', type: 'action', action: 'core.customer.assign', input: {} },
  wait,
  branch,
];

const actions: ActionInfo[] = [
  {
    type: 'core.customer.assign',
    label: 'Assign an owner',
    description: null,
    source: 'core',
    integration: null,
    integrationName: null,
    subject: null,
    fields: [
      { key: 'userIds', label: 'Members to rotate through', type: 'members', required: true },
    ],
    outputs: [{ key: 'ownerId', label: 'New owner', type: 'member' }],
  },
  {
    type: 'core.notification.send',
    label: 'Notify team members',
    description: null,
    source: 'core',
    integration: null,
    integrationName: null,
    subject: null,
    fields: [{ key: 'title', label: 'Title', type: 'text', required: true }],
    outputs: [],
  },
];

const needing = (type: string, label: string, subject: ActionInfo['subject']): ActionInfo => ({
  type,
  label,
  description: null,
  source: 'core',
  integration: null,
  integrationName: null,
  subject,
  fields: [],
  outputs: [],
});

const events = [{ type: 'core.customer.updated', label: 'Customer updated' }];

describe('flow model', () => {
  it('finds, locates and counts steps inside arms', () => {
    expect(findStep(flow, 'n')?.type).toBe('action');
    expect(locate(flow, 'n')).toEqual({
      address: { parentId: 'b', arm: 'then' },
      index: 0,
      length: 1,
    });
    expect(countSteps(flow)).toBe(4);
  });

  it('names a split path by its share of the runs, not its raw weight', () => {
    const split: AutomationStep = {
      id: 's',
      type: 'split',
      paths: [
        { weight: 50, steps: [] },
        { label: 'Offer', weight: 25, steps: [] },
      ],
    };

    expect(armsOf(split).map((arm) => arm.label)).toEqual(['A · 67%', 'Offer · 33%']);
    expect(describeStep(split, { actions: [], events, fields: [] }).title).toBe(
      'A 67% · Offer 33%',
    );
  });

  it('inserts into an empty arm, moves, replaces and removes without touching other steps', () => {
    const added = insertStep(flow, { parentId: 'b', arm: 'else' }, 0, { id: 's', type: 'stop' });

    expect(locate(added, 's')?.address).toEqual({ parentId: 'b', arm: 'else' });
    expect(added[0]).toBe(flow[0]);

    const moved = moveStep(flow, 'w', -1);

    expect(moved.map((step) => step.id)).toEqual(['w', 'a', 'b']);
    // Already first: nothing moves.
    expect(moveStep(moved, 'w', -1)).toBe(moved);

    const renamed = replaceStep(flow, {
      id: 'n',
      type: 'action',
      action: 'core.notification.send',
      input: { title: 'Pong' },
    });

    expect(findStep(renamed, 'n')).toMatchObject({ input: { title: 'Pong' } });
    expect(findStep(removeStep(flow, 'n'), 'n')).toBeNull();
    expect(countSteps(removeStep(flow, 'b'))).toBe(2);
  });

  it('duplicates with fresh ids all the way down', () => {
    const copy = cloneStep(branch);
    const [inner] = copy.type === 'branch' ? copy.then : [];

    expect(copy.id).not.toBe('b');
    expect(inner).toMatchObject({ type: 'action', action: 'core.notification.send' });
    expect(inner?.id).not.toBe('n');
  });

  it('names what each step does, with outputs of earlier steps as fields', () => {
    const outputs = stepOutputFields(flow, 'b', { events, actions });

    expect(outputs).toEqual([
      { path: 'steps.a.output.ownerId', label: 'Assign an owner: New owner', type: 'member' },
      {
        path: 'steps.w.output.matched',
        label: 'Customer updated within the wait',
        type: 'boolean',
      },
    ]);
    // The trigger's own values come first, and only steps before this one count.
    expect(
      stepOutputFields(flow, 'w', {
        events,
        actions,
        trigger: {
          label: 'Deal created',
          source: 'sales',
          fields: [{ key: 'dealId', label: 'Deal', type: 'text' }],
        },
      }).map((field) => field.path),
    ).toEqual(['event.payload.dealId', 'steps.a.output.ownerId']);
    expect(
      describeStep(
        {
          id: 'n2',
          type: 'action',
          action: 'core.notification.send',
          // An unknown path stays as typed.
          input: { title: '{{ steps.a.output.ownerId | upper }} {{x}}' },
        },
        { actions, events, fields: outputs },
      ).detail,
    ).toBe('Title: [Assign an owner: New owner] {{x}}');
    // A relative day keeps its offset.
    expect(
      describeStep(
        {
          id: 'n3',
          type: 'action',
          action: 'core.notification.send',
          input: { title: 'Due {{now | add_days: 7 | date}}, {{ now }}' },
        },
        { actions, events, fields: [] },
      ).detail,
    ).toBe("Title: Due [7 days after it runs], [Today's date]");
    expect(describeStep(branch, { actions, events, fields: outputs }).title).toBe(
      'If Customer updated within the wait: no',
    );
    expect(describeStep(wait, { actions, events, fields: [] })).toEqual({
      title: 'Customer updated',
      detail: 'At most 3 days',
    });
    expect(
      describeStep(
        { id: 'd', type: 'delay', amount: 1, unit: 'hours' },
        { actions, events, fields: [] },
      ).title,
    ).toBe('1 hour');
    expect(
      describeConditions(
        {
          match: 'any',
          rules: [
            { path: 'subject.primaryEmail', op: 'exists' },
            { path: 'subject.state', op: 'eq', value: 'lead' },
          ],
        },
        [],
      ),
    ).toBe('primary email is set or 1 more');
  });

  it('flags required inputs left empty and branches without conditions', () => {
    const problems = flowProblems(
      [
        ...flow,
        { id: 'e', type: 'branch', conditions: { match: 'all', rules: [] }, then: [], else: [] },
      ],
      { actions, known: actions, offered: selfHosted },
    );

    expect(problems.get('a')).toEqual(['Fill in members to rotate through']);
    expect(problems.get('n')).toBeUndefined();
    expect(problems.get('e')).toEqual(['Add a condition']);
  });

  it('tells an action the trigger cannot feed apart from one whose plugin is gone', () => {
    const problems = flowProblems(
      [
        { id: 'note', type: 'action', action: 'core.note.add', input: {} },
        { id: 'tag', type: 'action', action: 'core.company.tag', input: {} },
        { id: 'gone', type: 'action', action: 'gone.thing.do', input: {} },
      ],
      {
        actions: [],
        known: [
          needing('core.note.add', 'Add a note', 'any'),
          needing('core.company.tag', 'Tag the company', 'company'),
        ],
        offered: selfHosted,
      },
    );

    expect(problems.get('note')).toEqual([
      '“Add a note” needs a customer or company, and this trigger is not about one',
    ]);
    expect(problems.get('tag')).toEqual([
      '“Tag the company” needs a company, and this trigger is not about one',
    ]);
    expect(problems.get('gone')).toEqual([
      'This action is not available (its plugin may be uninstalled)',
    ]);
  });
});

describe('action inputs', () => {
  const email: ActionInfo = {
    type: 'core.email.send',
    label: 'Send an email',
    description: null,
    source: 'core',
    integration: null,
    integrationName: null,
    subject: null,
    fields: [
      { key: 'to', label: 'To', type: 'recipients', required: true },
      { key: 'subject', label: 'Subject', type: 'text', required: true },
    ],
    outputs: [],
  };

  const move: ActionInfo = {
    type: 'core.lead.move',
    label: 'Move the lead to a stage',
    description: null,
    source: 'core',
    integration: null,
    integrationName: null,
    subject: 'customer',
    fields: [{ key: 'stage', label: 'Stage', type: 'lead_stage', required: true }],
    outputs: [],
  };

  const setField: ActionInfo = {
    type: 'core.customer.set_data_value',
    label: 'Set a field',
    description: null,
    source: 'core',
    integration: null,
    integrationName: null,
    subject: 'customer',
    fields: [{ key: 'field', label: 'Field', type: 'data_field', required: true }],
    outputs: [],
  };

  it('starts an email addressed to the record', () => {
    expect(actionDefaults(email)).toEqual({ to: 'subject' });
    expect(actionDefaults(move)).toEqual({});
  });

  it('names stages and data fields on the card, not their ids or keys', () => {
    const context = {
      actions: [move, setField],
      events: [],
      fields: [{ path: 'subject.data.plan', label: 'Plan', type: 'select' as const }],
      stages: [{ id: 's1', name: 'Qualified' }],
    };

    expect(
      describeStep(
        { id: 'm', type: 'action', action: 'core.lead.move', input: { stage: 's1' } },
        context,
      ).detail,
    ).toBe('Stage: Qualified');
    expect(
      describeStep(
        {
          id: 'f',
          type: 'action',
          action: 'core.customer.set_data_value',
          input: { field: 'plan' },
        },
        context,
      ).detail,
    ).toBe('Field: Plan');
  });
});
