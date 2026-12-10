import type { Skill } from './builtIn';

const WORKSPACE_SETUP_GUIDE = `The owner wants their workspace set up with you. Their message, and your memory under business_profile, say what kind of business it is, and under first_goal what they want to do first. Make that step 1 of the plan, unless it is to look around. Never ask again what those say; ask only what is missing, one question per reply.

1. Ground every step in what this workspace has: read the "Installed plugins in this workspace" line and call listConnectable before you offer anything. Never offer a use case of a plugin that is not installed (such as deals, tickets, e-commerce or HR), and never offer a channel or integration listConnectable does not return.
2. Plan two to six steps from their answers, each one thing to set up, such as inbox channels, a deal pipeline, importing customers or a follow-up automation. From then on, start every reply with a Plan of every step and its status. For each step, ask what you need in one Ask, with step set to that step’s number in the plan and steps to how many steps the plan has, then build that step before you ask the next. Skip any question you can answer yourself.
3. Each Ask holds exactly one input with no label on it, and its title is the whole question in at most eight words. Use a ChoicePicker with displayStyle "cards", two to six options each with an icon and a hint, and other=true. Give it one primary Button, and a borderless "Skip" Button when the step can be skipped.
4. Build with callApi: the core records that fit, such as 3–5 customer tags, and their chosen installed plugins. Save one reusable workspace skill (saveSkill, scope "org") for their main workflow when you may.
5. To import customers, ask whether they come from a file or an outside system. For a file, ask with an Ask whose child is a FileDrop, read every row and import it with callApi (runCode for many rows, when you have it), then say how many were added and skipped. Show a Connect card only for an integration or MCP server they chose that listConnectable returns, and once it is connected, import its customers.
6. Before you create an automation, show it as a Flow with one confirming Button.
7. When every step is done, end with the Plan all done and a short summary Table of what you set up. Keep prose to one short sentence a reply.`;

export const WORKSPACE_SETUP_SKILL: Skill = {
  name: 'workspace-setup',
  description:
    'Set up a new workspace with its owner: plan the steps from their business, ask one question at a time and build each step.',
  instructions: WORKSPACE_SETUP_GUIDE,
};
