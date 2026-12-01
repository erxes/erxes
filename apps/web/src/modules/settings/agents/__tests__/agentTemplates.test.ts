import { IconFile } from '@tabler/icons-react';
import { describe, expect, it } from 'vite-plus/test';
import { type Template, templateOf } from '../agentTemplates';

const template = (id: string | null): Template => ({
  id,
  icon: IconFile,
  title: id ?? 'Blank',
  description: '',
  plugin: id?.split(':')[0] ?? null,
  actions: null,
  customers: false,
  name: '',
  instructions: '',
});

const TEMPLATES = [
  template('stark:front-desk'),
  template('wayne:front-desk'),
  template('wayne:guide'),
  template(null),
];

describe('the template an agent was made from', () => {
  it('is the one its `<plugin>:<name>` names', () => {
    expect(templateOf(TEMPLATES, 'wayne:front-desk')?.id).toBe('wayne:front-desk');
  });

  it('is a plugin’s of the bare name an agent made before kept', () => {
    expect(templateOf(TEMPLATES, 'guide')?.id).toBe('wayne:guide');
  });

  it('is none for a blank agent, or one no installed plugin offers any more', () => {
    expect(templateOf(TEMPLATES, null)).toBeUndefined();
    expect(templateOf(TEMPLATES, 'oscorp:guide')).toBeUndefined();
    expect(templateOf(TEMPLATES, 'front')).toBeUndefined();
  });
});
