import { AssistantPageAction } from '@erxes/core-contract';
import { agentTool } from '~/modules/agents/tool';

export const showOnPage = agentTool({
  name: 'showOnPage',
  description: `Show the member something on an erxes page, when seeing it helps more than prose: "where do I…", "show me…", or a form they are filling in. The panel draws a card; when the member is on that page it runs at once, otherwise the card's button takes them there and runs it. It never moves the member off their current page by itself.
- open: a page to go to.
- point: highlight one thing and scroll to it: a form field by its name (field), a table row by its record id (row), or a button, tab, link or heading by its visible text (label). note is the one line shown beside it.
- fill: type values into the page's form fields (values, keyed by field name), highlighted for the member to check. It never saves: the member presses Save. Never fill a password, key or token.
path is an app path: the [Page context] path, or one such as /contacts/customers, /contacts/customers/<id>, /contacts/companies/<id>, /products/<id> or /automations/<id>. Take field names and labels only from a [Page context] line. Do the work the member asked for yourself with callApi rather than walking them through screens; this tool changes no records.`,
  input: AssistantPageAction,
  execute: (action) => action,
});
