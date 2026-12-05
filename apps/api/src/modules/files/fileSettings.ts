import type { coreContract, FileSettings } from '@erxes/core-contract';
import type { InferContractRouterInputs } from '@orpc/contract';
import { type Db, organizations, type OrganizationSettings } from '@erxes/core-db';
import { EMAIL_IMAGE_TYPES } from '@erxes/core-db/emailEnums';
import { sql } from 'drizzle-orm';
import { config } from '~/config';
import { fail } from '~/http/errors';
import { unique } from '~/lib/contacts';
import { oneRow } from '~/lib/rows';
import { recordAudit } from '~/modules/audit/audit.service';
import { bucketAllowed, bucketRow } from './bucket';

const MB = 1024 * 1024;

/**
 * Never accepted, whatever the settings say: programs and scripts that run
 * when opened.
 */
const BLOCKED_EXTENSIONS = new Set([
  '.exe',
  '.msi',
  '.bat',
  '.cmd',
  '.com',
  '.scr',
  '.pif',
  '.cpl',
  '.ps1',
  '.vbs',
  '.vbe',
  '.wsf',
  '.jar',
  '.app',
  '.dll',
]);

const extensionOf = (name: string) => {
  const dot = name.lastIndexOf('.');

  return dot > 0 ? name.slice(dot).toLowerCase() : '';
};

/** Does `type/subtype` or the name's extension match one of the allowed entries? */
const typeAllowed = (allowed: string[], name: string, contentType: string) => {
  if (!allowed.length) {
    return true;
  }

  const extension = extensionOf(name);

  return allowed.some((entry) => {
    if (entry.startsWith('.')) {
      return entry === extension;
    }

    if (entry.endsWith('/*')) {
      return contentType.startsWith(entry.slice(0, -1));
    }

    return entry === contentType;
  });
};

/** The organisation's upload rules, within what this server accepts (the scope's organisation: row level security). */
export const fileSettingsOf = async (client: Db) => {
  const [row] = await client
    .select({ settings: organizations.settings })
    .from(organizations)
    .limit(1);

  const saved = row?.settings.files ?? {};
  const limitMb = config.files.maxSizeMb;

  return {
    maxSizeMb: Math.min(saved.maxSizeMb ?? limitMb, limitMb),
    allowedTypes: saved.allowedTypes ?? [],
    limitMb,
    storage: config.files.driver,
    bucketAllowed: bucketAllowed(),
    bucket: await bucketRow(client),
  };
};

export const assertPublicType = (contentType: string) => {
  if (!EMAIL_IMAGE_TYPES.some((type) => type === contentType)) {
    throw fail('FILE_TYPE_NOT_ALLOWED', 'Public pictures are PNG, JPEG, GIF or WebP', {
      allowedTypes: [...EMAIL_IMAGE_TYPES],
    });
  }
};

/**
 * Throws unless the settings accept a file of this name, type and size. A public file
 * (a picture for emails) must also be a PNG, JPEG, GIF or WebP.
 */
export const assertUploadAllowed = (
  settings: Pick<FileSettings, 'maxSizeMb' | 'allowedTypes'>,
  input: InferContractRouterInputs<typeof coreContract>['files']['createUpload'],
) => {
  if (input.public) assertPublicType(input.contentType);

  if (input.size > settings.maxSizeMb * MB) {
    throw fail('FILE_TOO_LARGE', `Files can be up to ${settings.maxSizeMb} MB`, {
      maxSizeMb: settings.maxSizeMb,
    });
  }

  if (
    BLOCKED_EXTENSIONS.has(extensionOf(input.name)) ||
    !typeAllowed(settings.allowedTypes, input.name, input.contentType)
  ) {
    throw fail('FILE_TYPE_NOT_ALLOWED', 'This type of file is not allowed', {
      allowedTypes: settings.allowedTypes,
    });
  }
};

export const updateFileSettings = async (
  client: Db,
  input: { maxSizeMb: number; allowedTypes: string[] },
) => {
  if (input.maxSizeMb > config.files.maxSizeMb) {
    throw fail('LIMIT_EXCEEDED', `This server accepts files up to ${config.files.maxSizeMb} MB`);
  }

  const before = await fileSettingsOf(client);

  const next: OrganizationSettings['files'] = {
    maxSizeMb: input.maxSizeMb,
    allowedTypes: unique(input.allowedTypes),
  };

  const org = oneRow(
    await client
      .update(organizations)
      .set({
        settings: sql`jsonb_set(${organizations.settings}, '{files}', ${JSON.stringify(next)}::jsonb)`,
        updatedAt: sql`now()`,
      })
      .returning({ id: organizations.id }),
  );

  await recordAudit(client, {
    action: 'settings.files_changed',
    targetType: 'organization',
    targetId: org.id,
    changes: {
      maxSizeMb: [before.maxSizeMb, next.maxSizeMb],
      allowedTypes: [before.allowedTypes, next.allowedTypes],
    },
  });

  return fileSettingsOf(client);
};
