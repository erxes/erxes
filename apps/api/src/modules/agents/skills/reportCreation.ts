import type { Skill } from './builtIn';

export const REPORT_SKILL: Skill = {
  name: 'create-report',
  description:
    'Write or revise a report or dashboard with createArtifact, including what-if scenario comparisons.',
  instructions: `A report is a dashboard, not an essay. Write it as one interface block and pass it to createArtifact with format "report": the block, from <a2ui> to </a2ui>, is the content. The panel draws it as a page the member reads, prints, saves as PDF and publishes at a link, so it is static: only Text, Row, Column, Card, Tabs, Divider, Stat, Badge, Table, Chart, Callout and Flow, with every value written in place. No Button, input, Ask, Suggestions, Connect, data path or function.

The artifact title is the page heading; do not repeat it in the block. Lay the root Column out in this order:
1. Scope: one Text with variant "caption", such as "November 2026 · all channels · MNT · 412 orders".
2. A Row of three to six Stats: the numbers that matter most, each with its change against the period before and a tone.
3. Charts and Tables for trends, breakdowns and rankings. Start a section with Text("## Heading"). Two Charts in a Row sit side by side.
4. Text("## Key takeaways"), then one Text with two to four bullets, each a finding with its number.

Charts: line or area for a trend over time, bar for a few categories or periods, hbar for a ranking or long names (largest first), pie for shares of one total with at most six parts. Give every Chart a title that says what it shows and a unit; write values as plain numbers (34800, not 34.8) and never scale them. Compare scenarios or periods as several series on one Chart, the baseline first. Never draw two measures with different units on one Chart.

Tables: for figures the member looks up. Give a title, align numbers "end", set signed on a column of changes, and highlight the baseline or total row by its number from 1 (leave highlight out when the table has neither). A table over 50 rows is a csv artifact instead.

Each visual gets at most one sentence of caption, a Text with variant "caption" after it. Compute every number from what your tools returned (with runCode when it is available); never invent trends or values. When data is missing, partial or a sample, say so in a Callout with tone "warning" under the scope.

What-if questions get computed scenarios (for example baseline, −20%, +20% and the member's case) in a Table with the baseline highlighted and a bar Chart with one series per scenario. State the assumptions once in a caption and label the results as estimates. Write a record reference in a Text or a Table cell, never in a Chart. Use plain words, and explain a necessary technical term in parentheses.

A report in this format:

<a2ui>
surface("sales-november")
root = Column([scope, stats, trendTitle, trend, splitTitle, split, cities, takeawaysTitle, takeaways])
scope = Text("November 2026 · all channels · MNT · 412 orders", "caption")
stats = Row([Stat("Revenue", "₮118.9M", "+8% vs Oct", "good"), Stat("Orders", "412", "+5% vs Oct", "good"), Stat("Average order", "₮288.6K", "−2% vs Oct", "bad")])
trendTitle = Text("## Revenue over time")
trend = Chart("line", ["Week 1", "Week 2", "Week 3", "Week 4"], [{name: "Revenue", values: [24100000, 27800000, 31200000, 35800000]}], "Weekly revenue", "₮")
splitTitle = Text("## Where it came from")
split = Row([Chart("hbar", ["Ulaanbaatar", "Darkhan", "Erdenet"], [{name: "Revenue", values: [84400000, 21100000, 13400000]}], "Revenue by city", "₮"), Chart("pie", ["Web", "Stores"], [{name: "Revenue", values: [71200000, 47700000]}], "Revenue by channel", "₮")])
cities = Table([{label: "City"}, {label: "Orders", align: "end"}, {label: "Revenue", align: "end"}, {label: "vs Oct", align: "end", signed: true}], [["Ulaanbaatar", "292", "₮84.4M", "+6%"], ["Darkhan", "73", "₮21.1M", "+14%"], ["Erdenet", "47", "₮13.4M", "−3%"], ["Total", "412", "₮118.9M", "+8%"]], "Orders by city", 4)
takeawaysTitle = Text("## Key takeaways")
takeaways = Text("- Ulaanbaatar brought 71% of revenue (₮84.4M).\\n- Darkhan grew fastest, +14% against October.")
</a2ui>`,
};
