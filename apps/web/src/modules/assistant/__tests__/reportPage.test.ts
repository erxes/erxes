// @vitest-environment happy-dom
import { formatter } from 'erxes-ui';
import { describe, expect, it } from 'vite-plus/test';
import { reportBody } from '../artifacts/report/page';

const WORDS = {
  data: 'View the numbers',
  steps: { trigger: 'When', if: 'If', action: 'Then', wait: 'Wait' },
};

const NAMES: Record<string, string> = { k2Xp9aQ0vB7LmN4rT: 'Bold & <Co>' };

const named = (text: string) =>
  text.replaceAll(/\[\[ref:(\w+)\]\]/g, (_token, handle: string) => NAMES[handle] ?? '');

const page = (lines: string[], title = 'Sales, November') => {
  const body = reportBody(
    { title, content: `<a2ui>\n${lines.join('\n')}\n</a2ui>` },
    { format: formatter('en'), words: WORDS, named },
  );

  return body === null ? null : new DOMParser().parseFromString(body, 'text/html');
};

const texts = (root: ParentNode | null | undefined, selector: string) =>
  Array.from(root?.querySelectorAll(selector) ?? [], (element) => element.textContent.trim());

describe('a report page', () => {
  it('heads the page with the title, then the scope, the stats and the sections', () => {
    const doc = page([
      'root = Column([scope, stats, title, takeaways])',
      'scope = Text("November 2026 · MNT", "caption")',
      'stats = Row([Stat("Revenue", "₮118.9M", "+8% vs Oct", "good"), Stat("Average order", "₮288.6K", "−2% vs Oct", "bad"), Stat("Orders", "412")])',
      'title = Text("## Key takeaways")',
      'takeaways = Text("- **Ulaanbaatar** brought 71% of revenue.\\n- Darkhan grew fastest.")',
    ]);

    expect(texts(doc, 'h1')).toEqual(['Sales, November']);
    expect(texts(doc, '.caption')).toEqual(['November 2026 · MNT']);
    expect(texts(doc, '.kpi strong')).toEqual(['₮118.9M', '₮288.6K', '412']);
    expect(texts(doc, '.kpi .up')).toEqual(['+8% vs Oct']);
    expect(texts(doc, '.kpi .down')).toEqual(['−2% vs Oct']);
    expect(texts(doc, 'h2')).toEqual(['Key takeaways']);
    expect(texts(doc, 'li')).toEqual([
      'Ulaanbaatar brought 71% of revenue.',
      'Darkhan grew fastest.',
    ]);
    expect(texts(doc, 'li strong')).toEqual(['Ulaanbaatar']);
  });

  it('draws a bar for each value, labelled in short, with the full numbers in a table', () => {
    const doc = page([
      'root = Chart("bar", ["Week 1", "Week 2"], [{name: "Revenue", values: [24100000, 35800000]}], "Weekly revenue", "₮")',
    ]);

    const chart = doc?.querySelector('figure.chart');

    expect(texts(chart, 'figcaption')).toEqual(['Weekly revenue']);
    expect(texts(chart, '.plot-x span')).toEqual(['Week 1', 'Week 2']);
    expect(texts(chart, '.bar .val')).toEqual(['₮24.1M', '₮35.8M']);
    expect(texts(chart, '.plot-y span')).toEqual(['₮0', '₮10M', '₮20M', '₮30M', '₮40M']);
    expect(texts(chart, 'details td')).toEqual(['₮24,100,000', '₮35,800,000']);
    expect(texts(chart, 'details summary')).toEqual(['View the numbers']);
    // One series needs no legend: the title says what it is.
    expect(chart?.querySelector('.legend')).toBeNull();

    const heights = Array.from(chart?.querySelectorAll('.bar') ?? [], (bar) =>
      bar.getAttribute('style'),
    );

    expect(heights).toEqual(['bottom:0%;height:60.25%', 'bottom:0%;height:89.5%']);
  });

  it('keeps close values apart in their short labels, and ticks exact', () => {
    const doc = page([
      'root = Chart("bar", ["Baseline", "+5%", "+10%", "+20%"], [{name: "Revenue", values: [1352400000, 1377400000, 1398400000, 1428100000]}], "Estimated revenue", "₮")',
    ]);

    // With one decimal all four would read "₮1.4B".
    expect(texts(doc, '.bar .val')).toEqual(['₮1.35B', '₮1.38B', '₮1.4B', '₮1.43B']);
    expect(texts(doc, '.plot-y span')).toEqual(['₮0', '₮500M', '₮1B', '₮1.5B']);
  });

  it('names a unit that is a word once on the axis, and on every value', () => {
    const doc = page([
      'root = Chart("bar", ["Mon", "Tue", "Wed"], [{name: "Opened", values: [42, 51, 38]}], "Tickets opened", "tickets")',
    ]);

    expect(texts(doc, '.plot-y span')).toEqual(['0', '20', '40', '60 tickets']);
    expect(texts(doc, '.bar .val')).toEqual(['42 tickets', '51 tickets', '38 tickets']);
  });

  it('tells small values apart in the numbers table', () => {
    const doc = page([
      'root = Chart("bar", ["A", "B"], [{name: "Rate", values: [0.001, 0.002]}], "Rates")',
    ]);

    expect(texts(doc, 'details td')).toEqual(['0.001', '0.002']);
  });

  it('gives the largest loss the whole lane when every value is a loss', () => {
    const doc = page([
      'root = Chart("hbar", ["Returns", "Discounts"], [{name: "Change", values: [-10, -20]}], "Losses")',
    ]);

    const lanes = Array.from(doc?.querySelectorAll('.htrack .bar') ?? [], (bar) =>
      bar.getAttribute('style'),
    );

    expect(lanes).toEqual(['left:50%;width:50%', 'left:0%;width:100%']);
  });

  it('names each series in a legend when a chart has several', () => {
    const doc = page([
      'root = Chart("line", ["Oct", "Nov"], [{name: "Web", values: [10, 12]}, {name: "Stores", values: [8, 7]}], "Orders by channel", "orders")',
    ]);

    expect(texts(doc, '.legend li')).toEqual(['Web', 'Stores']);
    expect(doc?.querySelectorAll('path.line')).toHaveLength(2);
    expect(texts(doc, '.dot .tip')).toEqual([
      'Oct · Web: 10 orders',
      'Nov · Web: 12 orders',
      'Oct · Stores: 8 orders',
      'Nov · Stores: 7 orders',
    ]);
  });

  it('ranks with horizontal bars and shares with a ring that adds up', () => {
    const doc = page([
      'root = Row([rank, share])',
      'rank = Chart("hbar", ["Ulaanbaatar", "Darkhan"], [{name: "Revenue", values: [84400000, 21100000]}], "By city", "₮")',
      'share = Chart("pie", ["Web", "Stores"], [{name: "Revenue", values: [75, 25]}], "By channel", "%")',
    ]);

    expect(texts(doc, '.hlabel')).toEqual(['Ulaanbaatar', 'Darkhan']);
    expect(texts(doc, '.hval')).toEqual(['₮84.4M', '₮21.1M']);
    expect(texts(doc, '.ring-parts small')).toEqual(['75%', '25%']);
    expect(texts(doc, '.ring-total')).toEqual(['100%']);
  });

  it('sets the highlighted row apart and colours a signed column', () => {
    const doc = page([
      'root = Table([{label: "City"}, {label: "Revenue", align: "end"}, {label: "vs Oct", align: "end", signed: true}], [["[[ref:k2Xp9aQ0vB7LmN4rT]]", "₮84.4M", "+6%"], ["Erdenet", "₮13.4M", "−3%"], ["Total", "₮97.8M", "—"]], "By city", 3)',
    ]);

    expect(texts(doc, 'figcaption')).toEqual(['By city']);
    expect(texts(doc, 'th')).toEqual(['City', 'Revenue', 'vs Oct']);
    expect(texts(doc, 'tr.highlight td')).toEqual(['Total', '₮97.8M', '—']);
    expect(texts(doc, 'td.up')).toEqual(['+6%']);
    expect(texts(doc, 'td.down')).toEqual(['−3%']);
    // A record reference reads as the record's name, written as text.
    expect(texts(doc, 'tbody tr:first-child td:first-child')).toEqual(['Bold & <Co>']);
  });

  it('writes a callout, a badge and a flow with its branches', () => {
    const doc = page([
      'root = Column([note, state, flow])',
      'note = Callout("Sample data", "Three days are missing.", "warning")',
      'state = Badge("Estimate", "info")',
      'flow = Flow("Win back", [{kind: "trigger", text: "No order for 60 days"}, {kind: "action", text: "Send the offer"}], [{label: "Opened", steps: [{kind: "wait", text: "7 days"}]}])',
    ]);

    expect(texts(doc, '.callout.warning strong')).toEqual(['Sample data']);
    expect(texts(doc, '.callout span')).toEqual(['Three days are missing.']);
    expect(texts(doc, '.badge.info')).toEqual(['Estimate']);
    expect(texts(doc, '.flow > .steps .step')).toEqual([
      'WhenNo order for 60 days',
      'ThenSend the offer',
    ]);
    expect(texts(doc, '.branch > b')).toEqual(['Opened']);
    expect(texts(doc, '.branch .step')).toEqual(['Wait7 days']);
  });

  it('writes what the assistant typed as text, never as markup', () => {
    const doc = page(
      ['root = Column([Text("<img src=x onerror=alert(1)> safe"), Stat("<b>Revenue</b>", "1")])'],
      '<script>alert(1)</script>',
    );

    expect(doc?.querySelector('script, img, .kpi b')).toBeNull();
    expect(texts(doc, 'h1')).toEqual(['<script>alert(1)</script>']);
    expect(texts(doc, '.kpi span')).toEqual(['<b>Revenue</b>']);
  });

  it('colours a loss written with its currency sign', () => {
    const doc = page([
      'root = Table([{label: "City"}, {label: "Change", signed: true}], [["Darkhan", "−$10"], ["Erdenet", "+$4"], ["Total", "—"]])',
    ]);

    expect(texts(doc, 'td.down')).toEqual(['−$10']);
    expect(texts(doc, 'td.up')).toEqual(['+$4']);
  });

  it('has no page for a report that repeats itself without end', () => {
    // Each of 24 columns holds the next one twice: sixteen million texts from 600 characters.
    const doubling = Array.from({ length: 24 }, (_, at) => {
      const next = at === 23 ? 'leaf' : `n${at + 1}`;

      return `${at === 0 ? 'root' : `n${at}`} = Column([${next}, ${next}])`;
    });

    expect(page([...doubling, 'leaf = Text("x")'])).toBeNull();
    // A divider between sections is the same component in two places, and is drawn in both.
    expect(
      page([
        'root = Column([a, rule, b, rule])',
        'a = Text("A")',
        'b = Text("B")',
        'rule = Divider()',
      ])?.querySelectorAll('hr'),
    ).toHaveLength(2);
  });

  it('has no page for a source it cannot read', () => {
    expect(page(['root = Nothing("x")'])).toBeNull();
    expect(page(['stats = Stat("Revenue", "1")'])).toBeNull();
  });
});
