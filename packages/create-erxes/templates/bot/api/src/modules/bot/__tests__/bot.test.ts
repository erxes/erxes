import type { DeliveredEvent } from '@erxes/plugin-sdk';
import { describe, expect, it } from 'vite-plus/test';
import { onBotEvent } from '#/modules/bot/bot.ts';

const at = new Date().toISOString();

const notice = (kind: string, noteId: string | null): DeliveredEvent => ({
  id: 'event-1',
  type: 'core.notification.created',
  organizationId: 'org-a',
  createdAt: at,
  data: {
    id: 'event-1',
    source: 'core',
    type: 'core.notification.created',
    version: 1,
    subjectType: null,
    subjectId: null,
    entityType: 'customer',
    entityId: 'customer-1',
    actorType: 'user',
    actorId: 'user-1',
    agentKeyId: null,
    payload: {
      userId: 'bot-1',
      plugin: '__id__',
      kind,
      title: 'Bold mentioned you',
      entityType: 'customer',
      entityId: 'customer-1',
      actorType: 'user',
      actorId: 'user-1',
      noteId,
      noteBody: noteId && '@bot can you look?',
      agentKeyId: null,
    },
    summary: null,
    link: null,
    occurredAt: at,
    createdAt: at,
  },
});

describe('bot', () => {
  it('leaves what is not a mention alone', async () => {
    await expect(onBotEvent(notice('core.customer.assigned', null))).resolves.toBeUndefined();
  });

  it('answers a mention through core, and fails for a retry while core is away', async () => {
    const mention = notice('core.note.mentioned', 'note-1');

    await expect(onBotEvent(mention)).rejects.toThrow('fetch failed');
  });
});
