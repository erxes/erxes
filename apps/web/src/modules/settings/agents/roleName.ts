/** What someone who does a verb is called. */
const DOERS: Record<string, string> = {
  add: 'keeper',
  analyse: 'analyst',
  analyze: 'analyst',
  answer: 'assistant',
  assign: 'assigner',
  brief: 'briefer',
  build: 'builder',
  call: 'caller',
  check: 'checker',
  clean: 'cleaner',
  collect: 'collector',
  compare: 'analyst',
  create: 'maker',
  draft: 'writer',
  email: 'sender',
  find: 'finder',
  flag: 'spotter',
  follow: 'follower',
  handle: 'handler',
  help: 'helper',
  list: 'reporter',
  look: 'checker',
  make: 'maker',
  manage: 'manager',
  monitor: 'watcher',
  organise: 'organizer',
  organize: 'organizer',
  plan: 'planner',
  prepare: 'planner',
  qualify: 'reviewer',
  remind: 'reminder',
  reply: 'assistant',
  report: 'reporter',
  research: 'researcher',
  review: 'reviewer',
  schedule: 'scheduler',
  score: 'reviewer',
  send: 'sender',
  sort: 'sorter',
  spot: 'spotter',
  sum: 'reporter',
  summarise: 'reporter',
  summarize: 'reporter',
  support: 'assistant',
  tag: 'tagger',
  tell: 'reporter',
  tidy: 'keeper',
  track: 'tracker',
  translate: 'translator',
  triage: 'sorter',
  update: 'keeper',
  watch: 'watcher',
  write: 'writer',
};

/** The same in Mongolian, by how the verb starts. */
const MONGOLIAN_DOERS: [stem: string, doer: string][] = [
  ['ангил', 'ангилагч'],
  ['бич', 'бичигч'],
  ['бүртгэ', 'бүртгэгч'],
  ['бэлтг', 'бэлтгэгч'],
  ['гарга', 'гаргагч'],
  ['залга', 'залгагч'],
  ['илгээ', 'илгээгч'],
  ['мэдээлэ', 'мэдээлэгч'],
  ['нэгтгэ', 'нэгтгэгч'],
  ['орчуул', 'орчуулагч'],
  ['сануул', 'сануулагч'],
  ['тайлагна', 'тайлагнагч'],
  ['товчил', 'товчлогч'],
  ['товчло', 'товчлогч'],
  ['төлөвлө', 'төлөвлөгч'],
  ['хариул', 'хариулагч'],
  ['хяна', 'хянагч'],
  ['цэгцл', 'цэгцлэгч'],
  ['шалга', 'шалгагч'],
  ['шинжил', 'шинжээч'],
  ['шинжлэ', 'шинжээч'],
];

/** Words that say when, whose or how many, which a role leaves out. */
const FILLER = new Set(
  `a all an any at daily day days each every everyone everything evening first hour hourly i it its
  latest list me month monthly morning my new night of open our out please quarterly recent some that
  the their them these this those today tomorrow up us we week weekly which whole year yesterday you
  your monday tuesday wednesday thursday friday saturday sunday over through
  бүр бүрийн бүх бүгдийг гараг гарагт даваа долоо маань манай мягмар лхагва миний өглөө өглөөний өдөр
  өдрийн өнөөдрийн өнгөрсөн орой пүрэв баасан бямба ням сар сарын тус хоног хоногийн цаг цагт шинэ
  энэ юм`.split(/\s+/),
);

/** Words that end what a verb is about: "leads | and flag the urgent ones". */
const BREAKS = new Set(
  `about after and are as before but by for from has have if in into is missing on or so than then to
  until when where while who with without ба болон бол`.split(/\s+/),
);

/** Names that end in an s and are not plurals. */
const SINGULAR = new Set(['analysis', 'business', 'news', 'sales', 'sms', 'status']);

const bare = (word: string) => word.toLowerCase().replace(/['’]s?$/, '');

const singular = (word: string) => {
  const low = word.toLowerCase();

  if (SINGULAR.has(low) || !low.endsWith('s') || low.endsWith('ss')) return word;

  if (low.endsWith('ies') && low.length > 4) return `${word.slice(0, -3)}y`;

  return /(?:ch|sh|ss|x)es$/.test(low) ? word.slice(0, -2) : word.slice(0, -1);
};

/** "checks" and "checking" are the verb "check". */
const doerOf = (word: string) => {
  const low = bare(word);

  const forms = [
    low,
    low.replace(/s$/, ''),
    low.replace(/ies$/, 'y'),
    low.replace(/ing$/, ''),
    low.replace(/ing$/, 'e'),
  ];

  const found = forms.find((form) => Object.hasOwn(DOERS, form));

  return found === undefined ? undefined : DOERS[found];
};

const mongolianDoerOf = (word: string) =>
  MONGOLIAN_DOERS.find(([stem]) => bare(word).startsWith(stem))?.[1];

/** The words a role keeps, up to the first one that ends the phrase. */
const phrase = (words: string[]) => {
  const kept: string[] = [];

  for (const word of words) {
    if (BREAKS.has(bare(word)) && kept.length > 0) break;

    if (!FILLER.has(bare(word)) && !BREAKS.has(bare(word))) kept.push(word);
  }

  return kept;
};

const titled = (words: string[]) => {
  const name = words
    // A sentence's first word loses its capital; an abbreviation keeps its own.
    .map((word) => (/^\p{Lu}\p{Ll}+$/u.test(word) ? word.toLowerCase() : word))
    .join(' ');

  return name.charAt(0).toUpperCase() + name.slice(1);
};

/**
 * A role of two or three words for a job said in a sentence: "Each morning, check unpaid
 * invoices and remind their owners" makes an "Unpaid invoice checker". Null when the sentence
 * names no work.
 */
export const roleName = (job: string): string | null => {
  const words = (job.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).filter(
    (word) => word.length <= 24,
  );

  const mongolian = /[а-яөүё]/i.test(job);
  const doer = mongolian ? mongolianDoerOf : doerOf;
  const at = words.findIndex((word) => doer(word) !== undefined);
  const verb = words[at];

  if (verb === undefined) {
    const about = mongolian ? [] : phrase(words).slice(0, 2).map(singular);

    return about.length > 0 ? titled([...about, 'assistant']) : null;
  }

  // Mongolian says what the work is about before the verb, English after it.
  const before = phrase(words.slice(0, at).toReversed()).slice(0, 2).toReversed();
  const after = mongolian ? [] : phrase(words.slice(at + 1)).slice(0, 4);
  const about = (after.length > 0 ? after : before).slice(-2);
  const name = [...about.map((word) => (mongolian ? word : singular(word))), doer(verb) ?? verb];

  return name.length > 1 ? titled(name) : null;
};
