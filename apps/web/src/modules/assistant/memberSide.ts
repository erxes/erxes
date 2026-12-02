import { z } from 'zod';

/** The entry kind the server writes for a member's message; its `data` is the parts as sent. */
const MEMBER_ENTRY = 'assistant.user';

/** The entry kind for a message a plugin posted in the member's chat: never the member's words. */
const PLUGIN_ENTRY = 'assistant.plugin';

/**
 * A member message's parts. The contract's `AssistantMessagePart` has this shape, but its module
 * builds schemas from tables, which stay out of the browser bundle.
 */
const MemberParts = z.array(z.looseObject({ type: z.string() }));

const PluginPosted = z.object({ postedBy: z.object({ plugin: z.string() }), parts: MemberParts });

const Stamped = z.array(z.looseObject({ timestamp: z.number() }));

/**
 * A message on the member's side of the conversation: its parts, when it was sent, and the plugin
 * that posted it when the member did not. Null for the agent's own entries.
 */
export const memberSide = (entry: { kind: string; model?: unknown[]; data?: unknown }) => {
  if (entry.kind !== MEMBER_ENTRY && entry.kind !== PLUGIN_ENTRY) return null;

  const posted = entry.kind === PLUGIN_ENTRY ? PluginPosted.safeParse(entry.data).data : undefined;

  return {
    parts: posted?.parts ?? MemberParts.safeParse(entry.data).data ?? [],
    at: Stamped.safeParse(entry.model).data?.[0]?.timestamp ?? null,
    postedBy: posted?.postedBy.plugin ?? null,
  };
};
