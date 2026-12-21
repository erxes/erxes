import { chatCategories } from '@erxes/core-db/schema';
import { oc } from '@orpc/contract';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { Id, listOf } from './common';
import { COMMON_ERRORS, ERRORS } from './errors';

const base = oc.errors({ ...COMMON_ERRORS, LIMIT_EXCEEDED: ERRORS.LIMIT_EXCEEDED });

/** The most categories a member keeps. */
export const CHAT_CATEGORIES_MAX = 50;

/** A member's own category in the chat list, which their conversations are filed under. */
export const ChatCategory = createSelectSchema(chatCategories, { id: Id }).pick({
  id: true,
  name: true,
  position: true,
  collapsed: true,
});

export type ChatCategory = z.infer<typeof ChatCategory>;

const name = z.string().trim().min(1).max(60);

const CategoryId = z.object({ id: Id });

/**
 * A member's own categories in the chat list ("Clients", "Team leads"): channels and direct
 * conversations are filed under them with `chat.updateMembership`. Nobody else sees them.
 */
export const chatCategoriesContract = {
  list: base
    .route({
      method: 'GET',
      path: '/chat/categories',
      summary: 'List my chat categories',
      description: "The caller's categories, in their order",
    })
    .output(listOf(ChatCategory)),
  create: base
    .route({
      method: 'POST',
      path: '/chat/categories',
      successStatus: 201,
      summary: 'Add a chat category',
      description: `Added last. 409 TAKEN when the caller has one by that name; 400 LIMIT_EXCEEDED past ${CHAT_CATEGORIES_MAX}`,
    })
    .input(z.object({ name }))
    .output(ChatCategory),
  update: base
    .route({
      method: 'PATCH',
      path: '/chat/categories/{id}',
      summary: 'Change a chat category',
      description: 'Rename it, or fold or unfold it in the list',
    })
    .input(CategoryId.extend({ name: name.optional(), collapsed: z.boolean().optional() }))
    .output(ChatCategory),
  reorder: base
    .route({
      method: 'PUT',
      path: '/chat/categories/order',
      summary: 'Reorder my chat categories',
      description: "Every one of the caller's categories, in their new order",
    })
    .input(z.object({ ids: z.array(Id).max(CHAT_CATEGORIES_MAX) }))
    .output(listOf(ChatCategory)),
  remove: base
    .route({
      method: 'DELETE',
      path: '/chat/categories/{id}',
      summary: 'Remove a chat category',
      description: 'Its conversations go back to Channels and Direct messages',
    })
    .input(CategoryId)
    .output(z.object({ ok: z.literal(true) })),
};
