import type { Skill } from './builtIn';

export const A2UI_DESIGN_SKILL: Skill = {
  name: 'a2ui-design',
  description:
    'Compose ultra-minimal, visual-first A2UI surfaces in chat without prose walls, filler captions, or redundant copy.',
  instructions: `Every A2UI component is a visual instrument, not a paragraph container. Strip every unnecessary word before emitting <a2ui>.

## Word budgets (strict)
- Surrounding chat text: 0–1 short sentence (<= 18 words) stating the headline answer. Never repeat figures, rows, or labels that appear inside <a2ui>.
- Text inside <a2ui>: omit unless a short section header (2–4 words) or a single 1-line takeaway (<= 12 words) adds real signal. Never put paragraphs, multi-sentence explanations, source caveats, or "click a button to…" instructions inside <a2ui>.
- Stat: label 1–3 words, value compact ("$4.0B", "412", "+14%"), optional change 1–2 words ("vs Oct").
- Table: short title (2–4 words), concise 1–2 word column headers, scannable cell values (<= 5 words each, no parenthetical notes or full sentences in cells). At most 8 rows unless the member asked for a full list.
- Badge / ChoicePicker chip / Button / Suggestion: 1–4 words max.
- Callout: only for real warnings, errors, or missing prerequisites — 1 short line (<= 14 words).
- Ask: crisp question title (<= 10 words), minimal option hints (<= 6 words each), zero instruction text explaining how to tap chips or submit.

## Component choice
- Headline KPIs -> Row of 2–4 Stats.
- Trends or distributions -> Chart (line/area for time, bar/hbar for ranked categories, pie for <= 6 shares).
- Structured records or comparisons -> Table (align numbers "end", mark delta columns signed: true).
- Interactive follow-ups -> Suggestions (2–3 crisp actions) or ChoicePicker chips.
- Workflow or status pipeline -> Flow or AgentCard.
- Generated video -> Video(viewPath, title, caption) with a 2–4 word title and optional 3–5 word caption.

## Anti-patterns to never emit
- Never write "Click an option below and send it to me…" or explain how A2UI controls work.
- Never dump bullet lists inside Text when Table, Chart, Stats, or Cards express the data directly.
- Never append methodology disclaimers ("Only one source verified…", "No prior run…") inside a surface.
- Never repeat the same number in prose, a Stat, and a Table unless each adds a distinct view.`,
};
