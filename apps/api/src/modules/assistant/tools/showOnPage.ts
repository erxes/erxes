import { AssistantPageAction } from '@erxes/core-contract';
import { agentTool } from '~/modules/agents/tool';

export const showOnPage = agentTool({
  name: 'showOnPage',
  description: `Guide the member on erxes pages, when seeing it helps more than prose: "where do I…", "show me how…", "walk me through…". Point and tour teach the page itself: where things are and what each button, tab, link, heading or row does. They never walk through a form's fields; when the member wants a form filled, use fill. Pick the kind that fits:
- point: one thing to look at or press: a table row by its record id (row), or a button, tab, link or heading by its visible text (label), with a title and a one-line note.
- tour: a walk around the page in up to 8 steps, each a target as for point with a title and a note. A step's path defaults to the step before's, so a tour can go on to the next page. advance "click" waits until the member presses the highlighted thing themselves and the press goes through; "next", the default, waits for the Next button. Use "click" for a press that changes what the page shows, such as a tab, a view or a link to the next page, and never for one that opens a form.
- fill: type values into the page's form fields (values, keyed by field name), highlighted for the member to check. It never saves: the member presses Save. Never fill a password, key or token.
- open: a page to go to.
The panel draws a card; when the member is on its page it runs at once, otherwise its button takes them there and runs it. It never moves the member off their page by itself. path is an app path: the [Page context] path, or one such as /contacts/customers, /contacts/customers/<id>, /contacts/companies/<id>, /products/<id> or /automations/<id>. Take labels and field names only from a [Page context] line, or for a later tour step from the page the step before opens. Do the work the member asked you to do yourself with callApi; this tool shows them how and changes no records.`,
  input: AssistantPageAction,
  execute: (action) => action,
});
