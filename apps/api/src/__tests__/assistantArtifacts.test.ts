import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { chat, errorsOf, resultsOf, textOf, userMessage } from './assistantChat';
import { useTestDatabase } from './db';
import { connectProvider, fakeModel, lastToolResult } from './fakeModel';
import { useTwoOrgs } from './support';

const KEY = 'fake-kimi-key-for-tests-0006';

const ABOUT = 'What the member asked for';

const report = (lines: string[]) => `<a2ui>\n${lines.join('\n')}\n</a2ui>`;

describe('assistant artifacts', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;

  const create = async (input: Record<string, unknown>) => {
    model.script((request) =>
      lastToolResult(request) === null
        ? { tool: 'createArtifact', input: { description: ABOUT, ...input } }
        : { text: 'Here it is.' },
    );

    const { view } = await chat(t.owner(), {
      model: 'kimi-k3',
      message: userMessage('Make me a file'),
    });

    expect(textOf(view)).toBe('Here it is.');

    return { created: resultsOf(view, 'createArtifact'), errors: errorsOf(view, 'createArtifact') };
  };

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
  });

  afterAll(() => model.close());

  it('returns a CSV document with a safe file name as the tool result', async () => {
    const { created } = await create({
      format: 'csv',
      title: 'Top customers: Q3/2026',
      content: 'Customer,Won deals\nNomin Trade,4\n"Altai, LLC",3\n',
    });

    expect(created).toEqual([
      {
        format: 'csv',
        title: 'Top customers: Q3/2026',
        description: ABOUT,
        filename: 'Top-customers-Q3-2026.csv',
        content: 'Customer,Won deals\nNomin Trade,4\n"Altai, LLC",3',
      },
    ]);
  });

  it('keeps a report and a Markdown document as written', async () => {
    const content = report([
      'root = Column([stats, trend, cities])',
      'stats = Row([Stat("Won", "12", "+3 vs Oct", "good"), Stat("Revenue", "₮84.4M")])',
      'trend = Chart("line", ["Oct", "Nov"], [{name: "Revenue", values: [71200000, 84400000]}], "Revenue by month", "₮")',
      'cities = Table([{label: "City"}, {label: "vs Oct", align: "end", signed: true}], [["Darkhan", "+14%"], ["Total", "+8%"]], "By city", 2)',
    ]);

    const written = await create({ format: 'report', title: 'Sales report', content });

    const markdown = await create({
      format: 'markdown',
      title: 'Meeting notes',
      content: '# Notes\n\n- Call Nomin on Monday',
    });

    expect(written.created).toEqual([
      {
        format: 'report',
        title: 'Sales report',
        description: ABOUT,
        filename: 'Sales-report.html',
        content,
      },
    ]);
    expect(markdown.created).toEqual([
      expect.objectContaining({
        filename: 'Meeting-notes.md',
        content: '# Notes\n\n- Call Nomin on Monday',
      }),
    ]);

    // Both are among the assistant's files, the report as the source it is drawn from.
    const { data } = await t.owner().assistant.files({});
    const kept = data.find(({ path }) => path === 'artifacts/Sales-report.report');

    expect(data.map(({ path }) => path)).toContain('artifacts/Meeting-notes.md');
    expect(await t.owner().assistant.fileContent({ id: kept?.id ?? '' })).toMatchObject({
      previewable: true,
      text: content,
    });
  });

  it('refuses a CSV whose rows do not match its header, and tells the model why', async () => {
    const { errors } = await create({
      format: 'csv',
      title: 'Broken',
      content: 'Customer,Won deals\nNomin Trade,4,extra\n',
    });

    expect(errors).toEqual([expect.stringMatching(/row 2 has 3 columns; the header has 2/i)]);
    expect(model.lastToolResult()).toMatch(/row 2 has 3 columns; the header has 2/i);
  });

  it('tags a report the model wrote without its tags', async () => {
    const { created } = await create({
      format: 'report',
      title: 'Orders',
      content: 'root = Stat("Orders", "412")',
    });

    expect(created).toEqual([
      expect.objectContaining({ content: '<a2ui>\nroot = Stat("Orders", "412")\n</a2ui>' }),
    ]);
  });

  it.each([
    {
      case: 'a button',
      lines: ['root = Button(Text("Refresh"), "primary", Event("refresh"))'],
      says: /static page and cannot hold a Button/,
    },
    {
      case: 'a value read from the data model',
      lines: ['root = Stat("Orders", $orders)'],
      says: /write every value in place/,
    },
    {
      case: 'children repeated per item of a data list',
      lines: ['root = List(_template($/items, item))', 'item = Text("Hello")'],
      says: /write every value in place/,
    },
    {
      case: 'a component the catalog does not have',
      lines: ['root = Gauge("Orders", 312)'],
      says: /could not be drawn/,
    },
    {
      case: 'a chart with fewer values than labels',
      lines: ['root = Chart("bar", ["Oct", "Nov"], [{name: "Revenue", values: [71200000]}])'],
      says: /2 labels but series "Revenue" has 1 values/,
    },
    {
      case: 'a pie of two series',
      lines: [
        'root = Chart("pie", ["Web", "Stores"], [{name: "Oct", values: [1, 2]}, {name: "Nov", values: [2, 3]}])',
      ],
      says: /is a pie: give it exactly one series/,
    },
    {
      case: 'a table row with a missing cell',
      lines: [
        'root = Table([{label: "City"}, {label: "Orders"}], [["Darkhan", "73"], ["Erdenet"]])',
      ],
      says: /2 columns but row 2 has 1 cells/,
    },
    {
      case: 'a highlighted row the table does not have',
      lines: ['root = Table([{label: "City"}], [["Darkhan"]], "Cities", 3)'],
      says: /highlights row 3 but has 1 rows/,
    },
  ])('refuses a report with $case, and tells the model what to fix', async ({ lines, says }) => {
    const { errors } = await create({
      format: 'report',
      title: 'Bad',
      content: report(lines),
    });

    expect(errors).toEqual([expect.stringMatching(says)]);
    expect(model.lastToolResult()).toMatch(says);
  });

  it('refuses text around the report block', async () => {
    const { errors } = await create({
      format: 'report',
      title: 'Bad',
      content: `Here is the report.\n${report(['root = Stat("Orders", "412")'])}`,
    });

    expect(errors).toEqual([expect.stringMatching(/Text outside the <a2ui> block/)]);
  });

  it('writes no HTML report: the model has no such format', async () => {
    const { errors } = await create({
      format: 'html',
      title: 'Sales report',
      content: '<h1>Sales</h1>',
    });

    expect(errors).toEqual([expect.stringMatching(/format: expected one of/)]);
  });

  it('refuses content over the size limit', async () => {
    const { errors } = await create({
      format: 'markdown',
      title: 'Huge',
      content: 'x'.repeat(300_000),
    });

    expect(errors).toHaveLength(1);
  });
});
