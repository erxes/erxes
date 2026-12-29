import type { Skill } from './builtIn';

export const VIDEO_SKILL: Skill = {
  name: 'create-video',
  description:
    'Generate animated MP4 videos with the built-in Remotion renderVideo tool and embed them inline with the A2UI Video component.',
  instructions: `Use the built-in Remotion \`renderVideo\` tool whenever the member asks for a video, animated briefing, product walkthrough, metrics reel, flow explainer, or visual summary.

## Storyboard rules (visual-first, zero text-bombs)
- Plan 3–6 crisp scenes totaling 12–35 seconds (hard limit 90s, 1–12 scenes).
- Keep every frame ultra-scannable: headings <= 6 words, labels <= 3 words, values compact ("$4.0B", "+18%"). Never put paragraphs or bullet essays on a slide.
- Match the aspect ratio to the destination: \`16:9\` for briefings/demos/walkthroughs, \`9:16\` for vertical clips, \`1:1\` for compact cards.
- Pick a cohesive theme: \`obsidian\` (warm dark studio, default), \`paper\` (crisp editorial light), or \`midnight\` (deep indigo slate).
- Use real data from tools or the conversation; never invent figures unless the member explicitly asks for a placeholder mockup.

## Scene types
- \`title\`: opening hook (eyebrow, heading, short subtitle, optional badge). 3–4s.
- \`metrics\`: 2–4 animated KPI cards (label, value, change, tone). 4–5s.
- \`chart\`: animated \`bar\`, \`hbar\`, \`line\`, or \`donut\` chart with numeric items and optional unit. 4–5s.
- \`table\`: animated 2–5 column comparison table (up to 6 rows) with optional \`highlightRow\` (1-based). 4–6s.
- \`flow\`: animated step pipeline (2–6 steps with kind: \`trigger\` | \`action\` | \`check\` | \`done\`). 4–6s.
- \`code\`: code panel (up to 12 lines) with sweeping \`spotlightLines\` (1-based) and short \`callout\`. 4–6s.
- \`compare\`: side-by-side before/after or A/B cards with optional \`delta\` badge. 4–5s.
- \`callout\`: punchy closing takeaway with up to 4 short pill tags. 3–4s.

## Audio (optional)
- If a voiceover or soundtrack file (\`.mp3\` or \`.wav\`) already exists in the workspace, pass its relative path in \`audioPath\` and pace scene durations to fit it.

## Delivery in chat
1. Call \`renderVideo\` with a clean workspace path like \`videos/q4-brief.mp4\`.
2. Embed the returned \`viewPath\` directly in an \`<a2ui>\` block using \`Video(viewPath, title, caption, _, aspect)\`, optionally paired with compact \`Suggestions\` for tweaks (theme, aspect, pacing).
3. Write at most one short line outside \`<a2ui>\`; never narrate every scene in text.

Example reply after \`renderVideo\` returns \`viewPath\`:

<a2ui>
surface("video-brief")
root = Column([player, next])
player = Video("/core/v1/files/F123/download", "Q4 Revenue Brief", "18s · 16:9", _, "16:9")
next = Suggestions(["Switch to paper theme", "Make 9:16 vertical", "Add flow scene"])
</a2ui>`,
};
