const SKILL_NAME_LENGTH = 64;

const CYRILLIC = new Map([
  ['а', 'a'],
  ['б', 'b'],
  ['в', 'v'],
  ['г', 'g'],
  ['д', 'd'],
  ['е', 'ye'],
  ['ё', 'yo'],
  ['ж', 'j'],
  ['з', 'z'],
  ['и', 'i'],
  ['й', 'i'],
  ['к', 'k'],
  ['л', 'l'],
  ['м', 'm'],
  ['н', 'n'],
  ['о', 'o'],
  ['ө', 'o'],
  ['п', 'p'],
  ['р', 'r'],
  ['с', 's'],
  ['т', 't'],
  ['у', 'u'],
  ['ү', 'u'],
  ['ф', 'f'],
  ['х', 'kh'],
  ['ц', 'ts'],
  ['ч', 'ch'],
  ['ш', 'sh'],
  ['щ', 'shch'],
  ['ъ', ''],
  ['ы', 'y'],
  ['ь', ''],
  ['э', 'e'],
  ['ю', 'yu'],
  ['я', 'ya'],
]);

const latin = (value: string) =>
  Array.from(value, (letter) => CYRILLIC.get(letter) ?? letter).join('');

const trimDashes = (value: string) => {
  let start = 0;
  let end = value.length;

  while (start < end && value[start] === '-') start += 1;

  while (end > start && value[end - 1] === '-') end -= 1;

  return value.slice(start, end);
};

export const SKILL_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;

const slugOf = (value: string) =>
  trimDashes(
    trimDashes(
      latin(value.toLowerCase())
        .normalize('NFKD')
        .replace(/\p{M}/gu, '')
        .replace(/[^a-z0-9]+/g, '-'),
    ).slice(0, SKILL_NAME_LENGTH),
  );

export const skillSlug = (value: string) => {
  const trimmed = value.trim();

  return SKILL_NAME.test(trimmed) ? trimmed : slugOf(trimmed);
};
