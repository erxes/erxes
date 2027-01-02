import type { Op } from '@earendil-works/chord/delta';
import type { ConversationView } from '@earendil-works/pi-durable';
import { ASSISTANT_THINKING_KINDS } from '@erxes/core-db/assistantEnums';
import { assistantAppearances, assistantSettings } from '@erxes/core-db/schema';
import { eventIterator, oc } from '@orpc/contract';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { assistantMemoryContract } from './agentMemory';
import { assistantChangesContract } from './assistantChanges';
import { assistantArtifactsContract } from './assistantArtifacts';
import { agentFilesContract } from './agentFiles';
import { AssistantWatchQuery, assistantEntriesContract } from './assistantEntries';
import { AssistantThread, AssistantThreadsQuery } from './assistantThreads';
import { cursorPageOf, Id, listOf } from './common';
import { COMMON_ERRORS, ERRORS } from './errors';
import { AssistantRecordType, ReferenceHandle } from './records';
import {
  ASSISTANT_CUSTOM_PROVIDER_LIMIT,
  AssistantProvider,
  BuiltinAssistantProvider,
} from './assistantProvider';
import { AssistantModelId, AssistantSendRequest } from './assistantSend';
import { AssistantThinkingLevel } from './values';

export * from './assistantProvider';

export { AssistantMessagePart, AssistantModelId, AssistantSendRequest } from './assistantSend';

export const AssistantModel = z.object({
  id: z.string(),
  family: z.string(),
  recommended: z.boolean(),
  name: z.string().nullable(),
  thinking: z
    .object({
      kind: z.enum(ASSISTANT_THINKING_KINDS),
      levels: z.array(AssistantThinkingLevel),
    })
    .nullable(),
});

export const AssistantProviderModels = z.object({
  provider: AssistantProvider,
  label: z.string(),
  models: z.array(AssistantModel),
  error: z.string().nullable(),
});

export type AssistantProviderModels = z.infer<typeof AssistantProviderModels>;

export const AssistantSettings = createSelectSchema(assistantSettings).pick({
  codeMode: true,
  defaultProvider: true,
  defaultModel: true,
});

export const AssistantSettingsChange = z
  .object({
    codeMode: z.boolean().optional(),
    defaultProvider: AssistantProvider.nullable().optional(),
    defaultModel: AssistantModelId.nullable().optional(),
  })
  .refine(
    (change) => Object.values(change).some((value) => value !== undefined),
    'nothing to update',
  )
  .refine(
    (change) =>
      (change.defaultProvider === undefined) === (change.defaultModel === undefined) &&
      (change.defaultProvider === null) === (change.defaultModel === null),
    'defaultProvider and defaultModel are set together',
  );

export const AssistantAppearance = createSelectSchema(assistantAppearances).pick({
  body: true,
  color: true,
  expression: true,
});

export type AssistantAppearance = z.infer<typeof AssistantAppearance>;

/** A conversation as the panel follows it: the whole view, then the changes of each commit. */
export type AssistantWatchEvent = { value: ConversationView } | { ops: readonly Op[] };

export const AssistantWatchEvent = z.custom<AssistantWatchEvent>(
  (event) => typeof event === 'object' && event !== null && ('value' in event || 'ops' in event),
);

export const AssistantRecord = z.discriminatedUnion('available', [
  z.object({
    available: z.literal(true),
    type: AssistantRecordType,
    id: Id,
    label: z.string(),
  }),
  z.object({ available: z.literal(false) }),
]);

export type AssistantRecord = z.infer<typeof AssistantRecord>;

const base = oc.errors(COMMON_ERRORS);

const {
  AGENT_REFUSED,
  AGENT_RUN_FAILED,
  ASSISTANT_BUSY,
  ASSISTANT_FILE_BUSY,
  ASSISTANT_FILE_TOO_LARGE,
  ASSISTANT_FILE_TYPE_NOT_SUPPORTED,
  ASSISTANT_FILE_UNAVAILABLE,
  ASSISTANT_FILE_UNREADABLE,
  ASSISTANT_INVALID_MESSAGE,
  ASSISTANT_KEY_UNREADABLE,
  ASSISTANT_MENTION_UNAVAILABLE,
  ASSISTANT_NO_CONNECTION,
  LIMIT_EXCEEDED,
} = ERRORS;

/** What sending a message answers with besides the common errors. */
const sending = base.errors({
  AGENT_REFUSED,
  AGENT_RUN_FAILED,
  ASSISTANT_BUSY,
  ASSISTANT_FILE_BUSY,
  ASSISTANT_FILE_TOO_LARGE,
  ASSISTANT_FILE_TYPE_NOT_SUPPORTED,
  ASSISTANT_FILE_UNAVAILABLE,
  ASSISTANT_FILE_UNREADABLE,
  ASSISTANT_INVALID_MESSAGE,
  ASSISTANT_KEY_UNREADABLE,
  ASSISTANT_MENTION_UNAVAILABLE,
  ASSISTANT_NO_CONNECTION,
  LIMIT_EXCEEDED,
});

export const assistantContract = {
  providers: base
    .route({
      method: 'GET',
      path: '/assistant/providers',
      summary: 'List AI providers',
      description:
        'The AI providers the assistant and agents run on: those connected in Integrations, oldest first, then the ones this server configures (ASSISTANT_CUSTOM_PROVIDERS). `locked`: this server runs one model and refuses a provider or model in any input',
    })
    .output(
      listOf(z.object({ provider: AssistantProvider, label: z.string() })).extend({
        locked: z.boolean().optional(),
      }),
    ),
  models: base
    .route({
      method: 'GET',
      path: '/assistant/models',
      summary: 'List chat models',
      description:
        'Chat models of each AI provider, best first: one connected in Integrations (its oldest active connection) or configured on this server (ASSISTANT_CUSTOM_PROVIDERS); `error` says why a list is empty without revealing the key',
    })
    .output(
      z.object({
        data: z
          .array(AssistantProviderModels)
          .max(BuiltinAssistantProvider.options.length + ASSISTANT_CUSTOM_PROVIDER_LIMIT),
      }),
    ),
  threads: base
    .route({
      method: 'GET',
      path: '/assistant/threads',
      summary: 'List conversations',
      description:
        "The conversations the signed-in member sees, most recently active first: their own with the assistant, and everyone's with the AI employees, which the team shares. `search` keeps those whose title has every word. `actsAs` (an AI employee's team member id) keeps those with that AI employee; else `scope` personal keeps the member's own with the assistant, employee those with any AI employee, and all (the default) both. `participants` are the members who wrote in a shared one, the latest first; empty in the member's own",
    })
    .input(AssistantThreadsQuery)
    .output(cursorPageOf(AssistantThread)),
  thread: base
    .route({
      method: 'GET',
      path: '/assistant/threads/{id}',
      summary: 'Get a conversation',
      description:
        "One of the signed-in member's conversations with the assistant, or anyone's with an AI employee, by id",
    })
    .input(z.object({ id: Id }))
    .output(AssistantThread),
  send: sending
    .route({
      method: 'POST',
      path: '/assistant/send',
      summary: 'Send a message to the assistant',
      description:
        "Send the member a message in a conversation, starting one without a threadId. The reply runs on the server; follow it with watch. plugin, agentKey and instance, all three and only without a threadId, start a conversation with that plugin's agent (the manifest's agents) about the plugin's instance: the plugin's setup picks the model, and the agent does only what both its key and the member may. actsAs, alone, starts a conversation with an AI employee by its team member id: it answers on its own model unless provider or model is given, and 404 when it is not active on the team. The team shares a conversation with an AI employee: any member may go on in it by threadId, each message names its sender, and the employee answers it with that sender's permissions. 404 for an agent the plugin doesn't declare or isn't installed with; 403 AGENT_REFUSED (data.plugin) when the plugin's setup refuses this member here; 502 AGENT_RUN_FAILED when the plugin's setup fails or answers badly; 400 LIMIT_EXCEEDED when the thread's AI employee reached its monthly token limit. A first message that fails leaves no thread. whenBusy, while a reply is being written: steer adds the message to it after its current step, followUp (the default) answers it next; until then it waits in the view's docs['pi.inbox'].items",
    })
    .input(AssistantSendRequest)
    .output(z.object({ threadId: Id })),
  watch: base
    .route({
      method: 'GET',
      path: '/assistant/threads/{id}/watch',
      summary: 'Follow a conversation live',
      description:
        "The conversation's view, then the changes of each commit, while this server runs it. A server that does not run it sends the view and ends; watch again a moment later. conversationId follows the session of one of the conversation's sub-agents; 404 when it has none with that id",
    })
    .input(AssistantWatchQuery)
    .output(eventIterator(AssistantWatchEvent)),
  ...assistantEntriesContract,
  ...agentFilesContract,
  updateThread: base
    .route({
      method: 'PATCH',
      path: '/assistant/threads/{id}',
      summary: 'Rename or pin a conversation',
      description:
        'Give the conversation a new title (1 to 120 characters), or pin or unpin it; send at least one',
    })
    .input(
      z
        .object({
          id: Id,
          title: z.string().trim().min(1).max(120).optional(),
          pinned: z.boolean().optional(),
        })
        .refine(
          (value) => value.title !== undefined || value.pinned !== undefined,
          'nothing to update',
        ),
    )
    .output(AssistantThread),
  seenReply: base
    .route({
      method: 'POST',
      path: '/assistant/threads/{id}/seen',
      summary: 'Mark an Assistant reply seen',
      description:
        'Record the latest completed reply visible in my conversation and clear its alerts',
    })
    .input(z.object({ id: Id, answer: z.int().positive() }))
    .output(z.object({ ok: z.literal(true) })),
  stopThread: base
    .route({
      method: 'POST',
      path: '/assistant/threads/{id}/stop',
      summary: 'Stop a reply',
      description: 'Stop the reply being written in a conversation; what it wrote so far stays',
    })
    .input(z.object({ id: Id }))
    .output(z.object({ ok: z.literal(true) })),
  removeThread: base
    .route({
      method: 'DELETE',
      path: '/assistant/threads/{id}',
      summary: 'Delete a conversation',
      description:
        'Delete the conversation and its messages. 403 NOT_ALLOWED for one with an AI employee that another member started, unless your role has assistant.manage',
    })
    .input(z.object({ id: Id }))
    .output(z.object({ ok: z.literal(true) })),
  reference: base
    .route({
      method: 'GET',
      path: '/assistant/references/{handle}',
      summary: 'Read a record a reply refers to',
      description:
        'The record a reply refers to, read now with your permissions; `available: false` when the handle was not issued to you or you cannot read the record',
    })
    .input(z.object({ handle: ReferenceHandle }))
    .output(AssistantRecord),
  record: base
    .route({
      method: 'GET',
      path: '/assistant/records/{type}/{id}',
      summary: 'Read a record for the assistant',
      description:
        'A record to mention or show as page context, read now with your permissions; `available: false` when you cannot read it',
    })
    .input(z.object({ type: AssistantRecordType, id: Id }))
    .output(AssistantRecord),
  settings: base
    .route({
      method: 'GET',
      path: '/assistant/settings',
      summary: 'Get assistant settings',
      description: "The organisation's assistant settings",
    })
    .output(AssistantSettings),
  updateSettings: base
    .route({
      method: 'PATCH',
      path: '/assistant/settings',
      summary: 'Change assistant settings',
      description:
        'Whether the assistant may run code in a sandbox to compute over API results, and the model a turn or agent runs on when it names none (null: the oldest connected AI provider). 404 NOT_FOUND when the provider is not connected in Integrations',
    })
    .input(AssistantSettingsChange)
    .output(AssistantSettings),
  appearance: base
    .route({
      method: 'GET',
      path: '/assistant/appearance',
      summary: 'Get the assistant’s avatar',
      description: "How the assistant's avatar looks to the signed-in member",
    })
    .output(AssistantAppearance),
  updateAppearance: base
    .route({
      method: 'PUT',
      path: '/assistant/appearance',
      summary: 'Change the assistant’s avatar',
      description: "Set the avatar's body, colour and resting expression for the signed-in member",
    })
    .input(AssistantAppearance)
    .output(AssistantAppearance),
  ...assistantMemoryContract,
  ...assistantArtifactsContract,
  ...assistantChangesContract,
};
