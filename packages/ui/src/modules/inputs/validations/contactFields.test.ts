import { describe, expect, it } from 'vite-plus/test';
import { emailSchema } from './emailValidation';
import { phoneSchema } from './phoneValidation';

describe('contact field validation', () => {
  it('keeps valid email addresses and rejects missing or malformed ones', () => {
    const contact = { email: 'name+label@example.org' };
    expect(emailSchema.parse(contact)).toEqual(contact);
    expect(emailSchema.safeParse({}).success).toBe(false);
    const result = emailSchema.safeParse({ email: 'name@' });
    expect(result.error?.issues[0]).toMatchObject({ path: ['email'], code: 'invalid_format' });
  });

  it.each(['12345678', '1234567890123456', '+12345678901'])('accepts %s', (phone) => {
    expect(phoneSchema.parse({ phone })).toEqual({ phone });
  });

  it.each([
    ['1234567', 'too_small'],
    ['12345678901234567', 'too_big'],
    ['1234+5678', 'invalid_format'],
    ['12345678a', 'invalid_format'],
    ['a12345678', 'invalid_format'],
    ['++12345678', 'invalid_format'],
  ])('reports the issue code for %s', (phone, code) => {
    const result = phoneSchema.safeParse({ phone });
    expect(result.error?.issues[0]).toMatchObject({ path: ['phone'], code });
  });
});
