import { type ActionInfo, type AutomationStep, BROADCAST_PLACEHOLDERS } from '@erxes/core-contract';
import { describe, expect, it } from 'vite-plus/test';
import type { EmailNode } from '~/modules/email/emailDocument';
import { emailBodyDocument, templateDocument, type TemplateTarget } from '../emailBody';
import { flowProblems } from '../flowChecks';
import { describeStep } from '../flowText';

const fields: TemplateTarget['fields'] = [
  { path: 'subject.firstName', label: 'First name', type: 'text' },
  { path: 'subject.primaryEmail', label: 'Primary email', type: 'text' },
];

const target: TemplateTarget = {
  subject: 'customer',
  organization: 'Acme',
  fields,
  nameOf: (name) => `<${name}>`,
};

const doc = (...content: EmailNode[]): EmailNode => ({
  type: 'doc',
  content: [{ type: 'paragraph', content }],
});

const text = (value: string): EmailNode => ({ type: 'text', text: value });

const variable = (id: string, label: string, fallback: string | null = null): EmailNode => ({
  type: 'variable',
  attrs: { id, label, fallback },
});

const link = (href: string): EmailNode => ({
  type: 'text',
  text: 'Open',
  marks: [{ type: 'link', attrs: { href } }],
});

const step = (body: unknown): AutomationStep => ({
  id: 'mail',
  type: 'action',
  action: 'core.email.send',
  input: { body },
});

describe('a broadcast template in an automation email', () => {
  it('maps every placeholder to the record’s value, keeping its fallback', () => {
    const template = doc(
      ...BROADCAST_PLACEHOLDERS.map((name) => variable(name, name, `no ${name}`)),
    );

    expect(templateDocument(template, target)).toEqual(
      doc(
        variable('subject.firstName', 'First name', 'no firstName'),
        variable('subject.lastName', '<lastName>', 'no lastName'),
        variable('subject.fullName', '<fullName>', 'no fullName'),
        variable('subject.primaryEmail', 'Primary email', 'no email'),
        variable('subject.primaryPhone', '<phone>', 'no phone'),
        variable('subject.code', '<code>', 'no code'),
        variable('subject.position', '<position>', 'no position'),
        text('Acme'),
      ),
    );
    expect(
      templateDocument(doc(variable('fullName', 'Name')), { ...target, subject: 'company' }),
    ).toEqual(doc(variable('subject.primaryName', '<fullName>')));
  });

  it('maps placeholders typed in text and links, never leaving a fallback as a filter', () => {
    expect(
      templateDocument(
        doc(
          text('Hi {{ firstName | friend }}, {{phone}} {{nothing | else}}!'),
          link('https://acme.mn/{{code | none}}?to={{email}}'),
          link('https://acme.mn/{{code fallback="none" label="Code"}}'),
        ),
        target,
      ),
    ).toEqual(
      doc(
        text('Hi '),
        variable('subject.firstName', 'First name', 'friend'),
        text(', '),
        variable('subject.primaryPhone', '<phone>'),
        text(' '),
        text('else'),
        text('!'),
        link('https://acme.mn/{{subject.code fallback="none"}}?to={{subject.primaryEmail}}'),
        link('https://acme.mn/{{subject.code fallback="none"}}'),
      ),
    );
  });
});

describe('an automation email’s message', () => {
  it('opens a plain-text message in the editor, its data as fields', () => {
    expect(
      emailBodyDocument(
        'Hi {{subject.firstName | default: "there"}},\nthanks\n\n{{now | date}}',
        fields,
      ),
    ).toEqual({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            text('Hi '),
            variable('subject.firstName', 'First name', 'there'),
            text(','),
            { type: 'hardBreak' },
            text('thanks'),
          ],
        },
        { type: 'paragraph', content: [variable('now | date', "Today's date")] },
      ],
    });
    expect(emailBodyDocument('', fields)).toBeNull();
  });
});

describe('an email step', () => {
  const actions: ActionInfo[] = [
    {
      type: 'core.email.send',
      label: 'Send an email',
      description: null,
      source: 'core',
      integration: null,
      integrationName: null,
      subject: null,
      fields: [{ key: 'body', label: 'Message', type: 'email_body', required: true }],
      outputs: [],
    },
  ];

  const problemsOf = (body: unknown) =>
    flowProblems([step(body)], { actions, known: actions, offered: () => true }).get('mail');

  it('needs a message', () => {
    expect(problemsOf(doc())).toEqual(['Fill in message']);
    expect(problemsOf(doc(text('Hello')))).toBeUndefined();
  });

  it('shows what it says on its card', () => {
    const body = doc(text('Hi '), variable('subject.firstName', 'First name'), text(' there'));

    expect(describeStep(step(body), { actions, events: [], fields }).detail).toContain(
      'Hi [First name] there',
    );
  });
});
