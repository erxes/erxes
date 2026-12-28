import { z } from 'zod';
import { Id } from './common';
import { EventType } from './platform';

/**
 * A plugin keeps a record of its own for team members (HR's people). Web then offers "Also add to
 * <label>", on by default, wherever someone adds or invites a member, to those who hold
 * `permission`. Once core has the members, web calls `POST <api.url>/memberRecords` with the
 * session token of whoever added them (`MemberRecordsRequest`, `MemberRecordsAnswer`).
 */
export const PluginMemberRecords = z.object({
  /** Where they go, in English (`People`); the manifest's `translations` give it in other languages. */
  label: z.string().trim().min(1).max(60),
  /** One of the manifest's `permissions`: the plugin refuses a member without it. */
  permission: EventType,
});

export type PluginMemberRecords = z.infer<typeof PluginMemberRecords>;

export const MemberRecordsRequest = z.object({ userIds: z.array(Id).min(1).max(50) });

export type MemberRecordsRequest = z.infer<typeof MemberRecordsRequest>;

/** Members who had a record already count as added: the call is safe to repeat. */
export const MemberRecordsAnswer = z.object({
  added: z.array(Id).max(50),
  /** Those it could not add, and why in words. */
  failed: z.array(z.object({ userId: Id, message: z.string().max(500) })).max(50),
});

export type MemberRecordsAnswer = z.infer<typeof MemberRecordsAnswer>;
