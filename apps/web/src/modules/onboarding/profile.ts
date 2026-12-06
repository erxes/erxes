import type { Session } from '@erxes/core-contract';

type Member = Pick<Session['user'], 'id' | 'email' | 'fullName' | 'username'>;

const USERNAME_MAX = 60;

const emailName = (email: string | null) => email?.split('@')[0] ?? '';

export const startingName = (user: Member) => user.fullName?.trim() || emailName(user.email);

const asUsername = (value: string) =>
  value
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '.')
    .replace(/^[._-]+|[._-]+$/g, '')
    .toLowerCase()
    .slice(0, USERNAME_MAX);

const usernameFor = (user: Member, fullName: string) =>
  [emailName(user.email), fullName, `member.${user.id}`]
    .map(asUsername)
    .find((candidate) => candidate.length >= 2) ?? 'member';

const tidy = (name: string) => name.trim().replace(/\s+/g, ' ');

export const profileChanges = (user: Member, name: string) => {
  const fullName = tidy(name);
  const renamed = fullName !== '' && fullName !== user.fullName;

  if (!fullName || (!renamed && user.username)) return null;

  return {
    id: user.id,
    ...(renamed ? { fullName } : {}),
    ...(user.username ? {} : { username: usernameFor(user, fullName) }),
  };
};
