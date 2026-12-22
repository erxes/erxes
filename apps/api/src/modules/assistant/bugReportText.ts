const REMOVED = '[removed]';

const SECRET_NAME =
  '(?:pass(?:word|wd|code|phrase)|pwd|secret|token|api[-_ ]?key|access[-_ ]?key|private[-_ ]?key|authorization|credentials?|cookie|session[-_ ]?id|jwt|otp)';

const QUOTED = String.raw`(\\*["'\x60])[\s\S]*?(?:\1|$)`;

const ACCESS = [
  /-----BEGIN [\s\S]*?(?:-----END [^-]*-----|$)/g,
  /\[\[ref:[^\]]*\]\]/g,
  /\b[a-z][a-z\d+.-]*:\/\/[^\s"'<>]+/gi,
  /\beyJ[\w-]+(?:\.[\w-]+)*/g,
  new RegExp(
    String.raw`[\w-]*${SECRET_NAME}(?!s\b)[\w-]*[\\"'\x60]*\s*(?:=>|[:=])\s*(?:${QUOTED}|(?:(?:bearer|basic|digest|token)\s+)?\S+(?:(?<=;)\s*[\w.-]+=\S+)*)`,
    'gi',
  ),
  new RegExp(String.raw`\b[\w-]*${SECRET_NAME}\s+(?:(?:is|was)\s+)?${QUOTED}`, 'gi'),
  new RegExp(String.raw`\b[\w-]*${SECRET_NAME}\s+(?:(?:is|was)\s+)?(?=\S*\d)(?=\S*[a-z])\S+`, 'gi'),
  /\bbearer\s+\S+/gi,
  /\b[Bb]asic\s+(?=\S*(?:[\d=]|[a-z][A-Z]))[\w+/=-]{8,}/g,
  /\b(?:sk|pk|xai|key|gh[a-z]|github_pat|glpat|xox[a-z])[-_][\w*.-]+/gi,
  /\b(?=[\w-]*\d)(?=[\w-]*[a-z])[\w-]{16,}/gi,
  /\b(?=[\w-]*(?:[A-Z]+[a-z]{1,2}){3})[\w-]{16,}/g,
  /\b[a-z]{32,}\b/gi,
];

const CONTACT = [
  /\b(?:[\w-]+\.)+[a-z]{2,}\/\S*/gi,
  /\bwww\.\S+/gi,
  /[^\s@<>"'(),;:]+@[^\s@<>"'(),;:]+/g,
  /\b\d{1,3}(?:\.\d{1,3}){3}\b/g,
  /\+?\d(?:[\s().-]?\d){5,}/g,
];

const literal = (name: string) =>
  new RegExp(
    `(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`,
    'giu',
  );

export const cleaner = (names: string[]) => {
  const known = [...new Set(names.map((name) => name.trim()))]
    .filter((name) => name.length > 1)
    .toSorted((a, b) => b.length - a.length)
    .map(literal);

  return (text: string) =>
    [...ACCESS, ...CONTACT, ...known]
      .reduce((left, pattern) => left.replace(pattern, REMOVED), text)
      .replace(/\s+/g, ' ')
      .trim();
};

export const sameWords = (text: string) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
