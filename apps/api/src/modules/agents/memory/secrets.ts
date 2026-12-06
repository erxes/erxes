const PATTERNS = [
  /\bsk-[A-Za-z0-9_-]{16,}/,
  /\b(?:ghp|gho|ghu|ghs|ghr|github_pat)_[A-Za-z0-9_]{20,}/,
  /\bxox[abposr]-[A-Za-z0-9-]{10,}/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bAIza[0-9A-Za-z_-]{35}\b/,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/i,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\./,
  /\b(?:password|passwd|pwd|api[_ -]?key|secret|token|нууц\s*үг)\s*[:=]\s*\S{4,}/i,
];

const looksRandom = (word: string) =>
  word.length >= 32 && /[a-z]/.test(word) && /[A-Z]/.test(word) && /\d/.test(word);

export const looksSecret = (text: string) =>
  PATTERNS.some((pattern) => pattern.test(text)) ||
  text.split(/[^A-Za-z0-9+/_=-]+/).some(looksRandom);
