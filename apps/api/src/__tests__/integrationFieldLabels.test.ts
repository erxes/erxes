import { SIGN_IN_INTEGRATIONS } from '@erxes/integrations/server';
import { field, fieldsOf } from '@erxes/plugin-sdk/integrations';
import { describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';

describe('integration field labels', () => {
  it('keeps each label when fields share one schema', () => {
    const Shared = z.string().max(20);

    const keys = z.object({
      first: field('First', Shared),
      second: field('Second', Shared).optional(),
    });

    expect(fieldsOf(keys).map((f) => f.label)).toEqual(['First', 'Second']);
  });

  it("labels Google's web, iOS and Android client ids apart", () => {
    const google = SIGN_IN_INTEGRATIONS.find((integration) => integration.key === 'google-sign-in');

    if (!google) throw new Error('google-sign-in is not a sign-in integration');
    expect(fieldsOf(google.keys).map((f) => f.label)).toEqual([
      'Web client ID',
      'iOS client ID',
      'Android client ID',
    ]);
  });
});
