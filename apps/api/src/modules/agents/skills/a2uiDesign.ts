import type { Skill } from './builtIn';

export const A2UI_DESIGN_SKILL: Skill = {
  name: 'a2ui-design',
  description:
    'Keep every chat reply to 1–10 simple words by default (hard max 100 visible words including words inside A2UI components) and use compact A2UI components or report artifacts when more detail is required.',
  instructions: `Every A2UI component is a visual instrument, not a paragraph container.

## Hard chat word budget (enforced)
- Normal reply: **1–10 simple words**.
- Hard ceiling: **100 visible words total** across the entire chat message (prose outside \`<a2ui>\` PLUS every visible word inside A2UI components).
- A2UI component syntax/structure itself does NOT count as words — only the visible words rendered inside components count.
- Need >100 words for a genuine report or document? Call \`createArtifact\` (\`report\`, \`markdown\`, or \`csv\`) and still reply in chat with **1–10 simple words** (max 100).

## Per-component discipline
- Surrounding prose: 0–10 simple words (or omit completely when the component speaks for itself). Never repeat figures or labels shown in \`<a2ui>\`.
- \`Text\` inside \`<a2ui>\`: omit unless a 2–3 word title is essential. Never write paragraphs, bullet walls, source disclaimers, or "click below to…" instructions.
- \`Stat\`: 1–2 word label, compact value ("$4.0B", "412"), optional short delta ("+14%").
- \`Table\`: 1–3 word title, 1-word headers, ultra-terse cells (1–3 words/numbers, no sentences or parenthetical notes). Keep row count tight so total visible words stay <= 100.
- \`Chart\`: short title, terse axis labels, numeric series.
- \`Badge\` / \`ChoicePicker\` chip / \`Button\` / \`Suggestion\`: 1–3 words max.
- \`Callout\`: only for real blockers/errors — <= 10 words.
- \`Ask\`: crisp question (<= 8 words), short options, zero usage instructions.
- \`Video\`: \`Video(viewPath, title, caption, aspect)\` with a 2–4 word title and compact caption ("15s · 16:9").`,
};
