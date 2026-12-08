import { AssistantPageAction } from '@erxes/core-contract';
import { agentTool } from '~/modules/agents/tool';

export const showOnPage = agentTool({
  name: 'showOnPage',
  description: `Guide the member on erxes pages, when seeing it helps more than prose: "where do I…", "show me how…", "walk me through…", or a form they are filling in. Pick the kind that fits:
- point: one thing to look at or press: a form field by its name (field), a table row by its record id (row), or a button, tab, link or heading by its visible text (label), with a title and a one-line note.
- tour: a walk through several steps, up to 8, each a target as for point with a title and a note. A step's path defaults to the step before's. advance "click" waits until the member presses the highlighted thing themselves (the click goes through, so a button opens what it opens); "next", the default, waits for the Next button. Use "click" for each press the task needs, so the member does the real work as the tour goes.
- fill: type values into the page's form fields (values, keyed by field name), highlighted for the member to check. It never saves: the member presses Save. Never fill a password, key or token.
- open: a page to go to.
The panel draws a card; when the member is on its page it runs at once, otherwise its button takes them there and runs it. It never moves the member off their page by itself. path is an app path: the [Page context] path, or one such as /contacts/customers, /contacts/customers/<id>, /contacts/companies/<id>, /products/<id> or /automations/<id>. Take field names and labels only from a [Page context] line, or for a later tour step from what the step before opens. Do the work the member asked you to do yourself with callApi; this tool shows them how and changes no records.`,
  input: AssistantPageAction,
  execute: (action) => action,
});
