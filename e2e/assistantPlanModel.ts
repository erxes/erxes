import type { Reply } from '../apps/api/src/__tests__/fakeModel';
import type { Turn } from './assistantTurn';

const invoiceAudit = ({ calls }: Turn): Reply => {
  if (calls.length === 0) {
    return {
      tool: 'updatePlan',
      input: {
        title: 'Invoice audit',
        steps: [
          { title: 'List overdue invoices', status: 'in_progress' },
          { title: 'Summarize totals', status: 'pending' },
        ],
      },
    };
  }

  if (calls.length === 1) {
    return {
      tool: 'updatePlan',
      input: {
        title: 'Invoice audit',
        steps: [
          { title: 'List overdue invoices', status: 'done' },
          { title: 'Summarize totals', status: 'done' },
        ],
      },
    };
  }

  return { text: 'Audit finished cleanly.' };
};

const partialSync = ({ calls }: Turn): Reply =>
  calls.length === 0
    ? {
        tool: 'updatePlan',
        input: {
          title: 'CRM sync',
          steps: [
            { title: 'Read contacts', status: 'done' },
            { title: 'Update deals', status: 'failed', note: 'Missing deals.write' },
            { title: 'Notify owner', status: 'skipped' },
          ],
        },
      }
    : { text: 'Stopped after permission error.' };

export const planReply = (turn: Turn): Reply | null => {
  if (turn.asked.startsWith('Audit overdue invoices')) return invoiceAudit(turn);

  if (turn.asked.startsWith('Run partial sync')) return partialSync(turn);

  return null;
};
