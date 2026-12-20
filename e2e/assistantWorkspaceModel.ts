import { z } from 'zod';
import type { Reply } from '../apps/api/src/__tests__/fakeModel';
import { addCustomer, type Turn } from './assistantTurn';

const parsed = <T>(schema: z.ZodType<T>, text: string | undefined) => {
  try {
    return schema.safeParse(JSON.parse(text ?? '')).data;
  } catch {
    return undefined;
  }
};

const SAVE_ORDERS = `
const rows = [['Ulaanbaatar', 292], ['Darkhan', 73], ['Erdenet', 47]];
const xlsx = await documents.writeXlsx('orders/cities.xlsx', {
  sheets: [{ name: 'Orders', headers: ['City', 'Orders'], rows }],
});
const csv = await documents.writeCsv('orders/cities.csv', { headers: ['City', 'Orders'], rows });
const docx = await documents.writeDocx('orders/cities.docx', {
  markdown: '# Orders by city\\n\\n| City | Orders |\\n| --- | --- |\\n| Ulaanbaatar | 292 |',
});
return { files: [xlsx, csv, docx] };
`;

const Saved = z.object({
  result: z.object({ files: z.array(z.object({ name: z.string(), downloadPath: z.string() })) }),
});

const saveOrders = ({ calls, results }: Turn): Reply => {
  if (calls.length === 0) {
    return { tool: 'runCode', input: { title: 'Save the city orders', code: SAVE_ORDERS } };
  }

  const files = parsed(Saved, results[0])?.result.files ?? [];

  return {
    text: [
      `Saved ${files.length} files:`,
      '',
      ...files.map((file) => `- [${file.name}](${file.downloadPath})`),
    ].join('\n'),
  };
};

const READ_ORDERS = `
const book = await documents.readXlsx({ path: 'orders/cities.xlsx' });
const table = await documents.parseCsv({ path: 'orders/cities.csv' });
const [city, orders] = book.sheets[0].rows[1];
return { top: city + ' with ' + orders + ' orders', csvRows: table.rows.length };
`;

const Listed = z.object({ files: z.array(z.object({ path: z.string() })) });

const ReadBack = z.object({ result: z.object({ top: z.string(), csvRows: z.number() }) });

const readOrders = ({ calls, results }: Turn): Reply => {
  if (calls.length === 0) return { tool: 'listWorkspace', input: { prefix: 'orders/' } };

  if (calls.length === 1) {
    return { tool: 'runCode', input: { title: 'Read the saved orders', code: READ_ORDERS } };
  }

  const kept = parsed(Listed, results[0])?.files.length ?? 0;
  const read = parsed(ReadBack, results[1])?.result;

  return {
    text: `The workspace keeps ${kept} files. The workbook starts with ${read?.top}; the CSV has ${read?.csvRows} rows.`,
  };
};

const ATTACHED_ID = /\(id ([\w-]+),/;

const FileText = z.object({ text: z.string() });

/** What the fake vision model reads off any scan. */
const SCAN_TEXT = 'INVOICE No. 4471\nTotal: 1,250,000 MNT';

const readScan = ({ calls, results, seen, images }: Turn): Reply => {
  const id = ATTACHED_ID.exec(seen)?.[1];

  if (!id) return { text: 'I do not see an attachment.' };

  if (calls.length === 0) return { tool: 'readFile', input: { id } };

  const firstLine = parsed(FileText, results[0])?.text.split('\n')[0];

  return { text: `I see ${images} page images. The scan starts with: ${firstLine}.` };
};

const SUBAGENT_RESEARCH = '[E2E research] Try to add a customer named ';

const SUBAGENT_WRITE = '[E2E write] Add a customer named ';

const Refused = z.object({ code: z.string() });

/** The child conversation of "Have a subagent look up": a refused write, a read, a saved file. */
const research = ({ asked, calls, records, results }: Turn): Reply => {
  const name = asked.slice(SUBAGENT_RESEARCH.length).split(',')[0];

  if (calls.length === 0) {
    return {
      tool: 'callApi',
      input: { procedure: 'customers.create', input: { firstName: name } },
    };
  }

  if (calls.length === 1) {
    return { tool: 'callApi', input: { procedure: 'customers.list', input: { limit: 3 } } };
  }

  if (calls.length === 2) {
    return {
      tool: 'writeWorkspace',
      input: { path: 'research/customers.json', content: JSON.stringify(records) },
    };
  }

  const code = parsed(Refused, results[0])?.code;

  return { text: `The write was refused (${code}). Saved research/customers.json.` };
};

const Delegated = z.object({
  answer: z.string(),
  writtenFiles: z.array(z.object({ path: z.string(), downloadPath: z.string() })).default([]),
});

const delegate = (
  { calls, results }: Turn,
  input: { title: string; task: string; allowWrites?: boolean },
): Reply => {
  if (calls.length === 0) return { tool: 'runSubagent', input };

  const done = parsed(Delegated, results[0]);
  const links = done?.writtenFiles.map((file) => `[${file.path}](${file.downloadPath})`) ?? [];
  const files = links.length ? ` Files: ${links.join(', ')}.` : '';

  return { text: `The subagent says: ${done?.answer ?? 'nothing'}${files}` };
};

const LOOK_UP = /^Have a subagent look up customers and try to add (.+)$/;

const DELEGATED_ADD = /^Have a subagent add a customer named (.+)$/;

/** The replies of a delegated task's own conversation, and of the vision model reading a scan. */
const insideReply = (turn: Turn): Reply | null => {
  if (turn.asked.startsWith('Transcribe scanned PDF')) return { text: SCAN_TEXT };

  if (turn.asked.startsWith(SUBAGENT_RESEARCH)) return research(turn);

  if (turn.asked.startsWith(SUBAGENT_WRITE)) {
    return addCustomer(turn.asked.slice(SUBAGENT_WRITE.length), turn);
  }

  return null;
};

/** The replies for the chat's workspace, its documents, scans and delegated tasks; null for any other turn. */
export const workspaceReply = (turn: Turn): Reply | null => {
  const lookedUp = LOOK_UP.exec(turn.asked)?.[1];

  if (lookedUp) {
    return delegate(turn, {
      title: 'Look up customers',
      task: `${SUBAGENT_RESEARCH}${lookedUp}, then list three customers and save them to research/customers.json`,
    });
  }

  const delegated = DELEGATED_ADD.exec(turn.asked)?.[1];

  if (delegated) {
    return delegate(turn, {
      title: 'Add the customer',
      task: `${SUBAGENT_WRITE}${delegated}`,
      allowWrites: true,
    });
  }

  if (turn.asked.startsWith('Save the city orders')) return saveOrders(turn);

  if (turn.asked.startsWith('Read the saved orders')) return readOrders(turn);

  if (turn.asked.startsWith('What does the scan say')) return readScan(turn);

  return insideReply(turn);
};
