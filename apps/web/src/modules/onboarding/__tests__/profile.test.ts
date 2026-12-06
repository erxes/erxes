import { describe, expect, it } from 'vite-plus/test';
import { profileChanges } from '../profile';

const member = {
  id: 'u1',
  email: 'ada@acme.test',
  fullName: 'Ada Byron Lovelace',
  username: 'ada',
  middleName: 'Byron',
  lastName: 'Lovelace',
};

describe('saving the onboarding name', () => {
  it('clears the old middle and last name when the new name is one word', () => {
    expect(profileChanges(member, 'Ada')).toEqual({
      id: 'u1',
      fullName: 'Ada',
      firstName: 'Ada',
      middleName: '',
      lastName: '',
    });
  });

  it('leaves the last name out for a one-word name when there was none', () => {
    expect(
      profileChanges({ ...member, fullName: null, middleName: null, lastName: null }, 'Ada'),
    ).toEqual({ id: 'u1', fullName: 'Ada', firstName: 'Ada' });
  });
});
