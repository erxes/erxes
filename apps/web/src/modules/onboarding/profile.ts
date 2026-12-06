import type { Session } from '@erxes/core-contract';

type Member = Pick<
  Session['user'],
  'id' | 'email' | 'fullName' | 'username' | 'middleName' | 'lastName'
>;

const USERNAME_MAX = 60;

const NAME_PART_MAX = 100;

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

const nameParts = (fullName: string) => {
  const [firstName = fullName, ...rest] = fullName.split(' ');

  return { firstName, lastName: rest.join(' ') };
};

export const namePartTooLong = (name: string) =>
  Object.values(nameParts(tidy(name))).some((part) => part.length > NAME_PART_MAX);

export const profileChanges = (user: Member, name: string) => {
  const fullName = tidy(name);

  if (!fullName || (fullName === user.fullName && user.username)) return null;

  const { firstName, lastName } = nameParts(fullName);

  return {
    id: user.id,
    fullName,
    firstName,
    ...(user.middleName ? { middleName: '' } : {}),
    ...(lastName || user.lastName ? { lastName } : {}),
    ...(user.username ? {} : { username: usernameFor(user, fullName) }),
  };
};
