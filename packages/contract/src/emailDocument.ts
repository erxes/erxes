import { EMAIL_MARK_TYPES, EMAIL_NODE_TYPES } from '@erxes/core-db/emailEnums';
import type { EmailNode } from '@erxes/core-db/schema';
import { z } from 'zod';
import { CORE_API_PREFIX } from './values';

/** Where a link may go: the web, mail or a call. */
const LINK = /^(https?:\/\/|mailto:|tel:)/i;

/** Where a picture may come from: the web, or a public file of core's (made a full address when sent). */
const PICTURE = new RegExp(`^(https?://|${CORE_API_PREFIX}/files/public/)`, 'i');

/** Attributes holding a link, and those holding a picture's address. */
export const EMAIL_LINK_ATTRS = ['href', 'url', 'externalLink', 'link'];
export const EMAIL_PICTURE_ATTRS = ['src', 'image'];

/** The largest document, as JSON: far above any email, far below the request limit. */
const MAX_DOCUMENT = 200_000;

const Attrs = z.record(z.string().max(64), z.json());

/** A blank address, or one with an allowed scheme; a placeholder may follow the scheme. */
const isAllowed = (value: unknown, pattern: RegExp) =>
  value === null ||
  value === undefined ||
  value === '' ||
  (typeof value === 'string' && pattern.test(value.trim()));

export const isEmailLink = (value: unknown) => isAllowed(value, LINK);

export const isEmailPicture = (value: unknown) => isAllowed(value, PICTURE);

interface DocumentRules {
  field: RegExp;
  fieldMessage: string;
  startsWithField: RegExp | null;
}

/** Links and pictures by scheme, a placeholder's name and fallback, and no rules shown per recipient. */
const checkAttrs = (
  type: string,
  attrs: z.infer<typeof Attrs>,
  ctx: z.RefinementCtx,
  rules: DocumentRules,
) => {
  const refuse = (key: string, message: string) =>
    ctx.addIssue({ code: 'custom', path: ['attrs', key], message });

  const isField = (value: unknown) =>
    rules.startsWithField !== null && isAllowed(value, rules.startsWithField);

  for (const key of EMAIL_LINK_ATTRS) {
    if (!isEmailLink(attrs[key]) && !isField(attrs[key]))
      refuse(key, 'a web, mailto: or tel: link');
  }

  for (const key of EMAIL_PICTURE_ATTRS) {
    if (!isEmailPicture(attrs[key]) && !isField(attrs[key])) refuse(key, 'an http(s) address');
  }

  if (attrs.visibilityRule !== undefined && attrs.visibilityRule !== null) {
    refuse('visibilityRule', 'shown to every recipient: conditions are not supported');
  }

  if (type !== 'variable') return;

  if (typeof attrs.id !== 'string' || !rules.field.test(attrs.id)) {
    refuse('id', rules.fieldMessage);
  }

  const { fallback } = attrs;

  if (
    fallback !== undefined &&
    fallback !== null &&
    (typeof fallback !== 'string' || /[{}|]/.test(fallback) || fallback.length > 100)
  ) {
    refuse('fallback', 'up to 100 characters, without { } or |');
  }
};

/**
 * The email editor's document (maily JSON): a `doc` node, up to 200 KB as JSON. Raw HTML and
 * repeated blocks are refused, links are web, mail or phone only, pictures web only.
 */
const emailDocument = (rules: DocumentRules) => {
  const EmailMark = z
    .object({ type: z.enum(EMAIL_MARK_TYPES), attrs: Attrs.optional() })
    .superRefine(({ type, attrs }, ctx) => attrs && checkAttrs(type, attrs, ctx, rules));

  const EmailNodeSchema: z.ZodType<EmailNode> = z.lazy(() =>
    z
      .object({
        type: z.enum(EMAIL_NODE_TYPES),
        attrs: Attrs.optional(),
        content: z.array(EmailNodeSchema).max(1000).optional(),
        marks: z.array(EmailMark).max(20).optional(),
        text: z.string().max(20_000).optional(),
      })
      .superRefine(({ type, attrs }, ctx) => attrs && checkAttrs(type, attrs, ctx, rules)),
  );

  return EmailNodeSchema.refine((node) => node.type === 'doc', {
    message: 'a doc node',
    path: ['type'],
  }).refine((node) => JSON.stringify(node).length <= MAX_DOCUMENT, 'at most 200 KB');
};

export const EmailDocument = emailDocument({
  field: /^[A-Za-z]+$/,
  fieldMessage: 'a field name in letters',
  startsWithField: null,
});

export const AutomationEmailDocument = emailDocument({
  field: /^[^{}]{1,200}$/,
  fieldMessage: 'a value the run holds',
  startsWithField: /^\{\{/,
});
