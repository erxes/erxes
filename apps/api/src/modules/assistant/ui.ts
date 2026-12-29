import { A2uiError, A2uiGenerator, CatalogConfig, InMemoryCatalogProvider } from '@a2ui/agent';
import catalog from '@erxes/assistant-catalog/catalog.json';

const createProcessor = () => {
  const loaded = new InMemoryCatalogProvider(catalog).load();

  return new A2uiGenerator([new CatalogConfig(loaded)]).createProcessor({
    [loaded.protocolVersion]: { supportedCatalogIds: [loaded.id] },
  });
};

let cached: ReturnType<typeof createProcessor> | undefined;

const processor = () => (cached ??= createProcessor());

export const UI_EXAMPLES = [
  `## Top customers, October 2026

Ranked by paid orders.

<a2ui>
surface("top-customers")
root = Column([stats, table, actions, next])
stats = Row([Stat("Revenue", "₮48.2M", "+12%", "good"), Stat("Orders", "312"), Stat("Average order", "₮154K")])
table = Table([{label: "Customer"}, {label: "Revenue", align: "end"}], [["[[ref:k2Xp9aQ0vB7LmN4rT]]", "₮9.4M"], ["[[ref:p8Lm2cV5xQ1nR7sWd]]", "₮7.1M"]])
actions = Row([Button(Text("Email these customers"), "primary", Event("email_top_customers")), Button(Text("Show all 148"), "default", Event("show_all_customers"))])
next = Suggestions(["Compare to September", "Only new customers"])
</a2ui>`,
  `## New task

I need two details before I create the task.

<a2ui>
surface("new-task")
$/form/priority = ["normal"]
$/form/assignee = []
$/form/due = ""
root = Ask("Who takes it, and by when?", fields, send)
fields = Column([priority, assignee, due])
priority = ChoicePicker("Priority", "mutuallyExclusive", [{label: "Normal", value: "normal"}, {label: "Urgent", value: "urgent"}], $/form/priority, "chips")
assignee = MemberPicker("Assign to", $/form/assignee)
due = DateTimeInput($/form/due, true, false, _, _, "Due date")
send = Button(Text("Create task"), "primary", Event("create_task", {priority: $/form/priority, assignee: $/form/assignee, due: $/form/due}))
</a2ui>`,
  `<a2ui>
surface("reach")
$/form/channel = ["email"]
root = Ask("Where should the offer go out?", channel, send)
channel = ChoicePicker(_, "mutuallyExclusive", [{label: "Email", value: "email", icon: "mail", hint: "Newsletter list"}, {label: "SMS", value: "sms", icon: "phone", hint: "Customers with a phone"}, {label: "Messenger", value: "messenger", icon: "message", hint: "Recent chats"}], $/form/channel, "cards")
send = Button(Text("Next"), "primary", Event("pick_channel", {channel: $/form/channel}))
</a2ui>`,
  `Sign in to Fal.ai here; I won't see your key.

<a2ui>
surface("connect-fal")
root = Connect("mcp", "https://mcp.fal.ai/mcp-relay", "Fal.ai")
</a2ui>`,
  `## Monday lead report

Lead Reporter is hired and starts next Monday.

<a2ui>
surface("monday-lead-report")
root = Column([employee, next])
employee = AgentCard("m4Tz8rW1yH6JpKq3C", "Lead Reporter", "Sums up last week's new leads", "active", "Every Mon · 09:00", "Mon 12 Oct, 09:00", _, "squircle", "teal", "happy")
next = Suggestions(["Run it now", "Send it on Fridays too"])
</a2ui>`,
];

export const uiFormat = () => processor().promptSnippet;

/**
 * A text as the panel reads it: its prose and its interface blocks, each block as the messages
 * a renderer applies. Throws `A2uiError` when a block can't be drawn.
 */
export const uiParts = (text: string) => processor().parseResponse(text);

export const uiProblem = (reply: string) => {
  try {
    uiParts(reply);

    return null;
  } catch (error) {
    if (error instanceof A2uiError) return error.message;

    throw error;
  }
};

/** Removes `<a2ui>...</a2ui>` blocks from text for plain previews, notices and external bridges. */
export const stripUiBlocks = (text: string, replacement = '') =>
  text
    .replaceAll(/<a2ui>[\s\S]*?(?:<\/a2ui>|$)/g, replacement)
    .replaceAll(/\n{3,}/g, '\n\n')
    .trim();

/** Keeps valid `<a2ui>` blocks intact and strips malformed ones so chat never renders raw syntax. */
export const safeUiBody = (text: string) => {
  const trimmed = text.trim();

  if (!trimmed.includes('<a2ui>')) return trimmed;

  return uiProblem(trimmed) === null ? trimmed : stripUiBlocks(trimmed);
};
