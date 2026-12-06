const TWO_PART_SUFFIXES = new Set([
  'co.uk',
  'org.uk',
  'ac.uk',
  'gov.uk',
  'com.au',
  'net.au',
  'org.au',
  'co.nz',
  'co.jp',
  'co.kr',
  'co.in',
  'co.za',
  'com.br',
  'com.cn',
  'com.mx',
  'com.sg',
  'com.tr',
  'com.mn',
  'org.mn',
  'gov.mn',
  'edu.mn',
]);

const SHARED_HOSTING_SUFFIXES = new Set([
  'github.io',
  'gitlab.io',
  'pages.dev',
  'workers.dev',
  'vercel.app',
  'netlify.app',
  'fly.dev',
  'onrender.com',
  'herokuapp.com',
  'railway.app',
  'run.app',
  'web.app',
  'firebaseapp.com',
  'appspot.com',
  'azurewebsites.net',
  'cloudfront.net',
  'amazonaws.com',
  'fastly.net',
  'hf.space',
  'replit.app',
  'deno.dev',
  'ngrok.io',
  'ngrok-free.app',
]);

const isAddress = (host: string) => /^[\d.]+$/.test(host) || host.startsWith('[');

const onSharedHosting = (labels: string[]) =>
  labels.some((_, index) => SHARED_HOSTING_SUFFIXES.has(labels.slice(index).join('.')));

const registrableDomain = (url: URL) => {
  const host = url.hostname.toLowerCase();
  const labels = host.split('.');

  if (isAddress(host) || onSharedHosting(labels)) return null;

  const keep = TWO_PART_SUFFIXES.has(labels.slice(-2).join('.')) ? 3 : 2;

  return labels.length < keep ? null : labels.slice(-keep).join('.');
};

export const apexOf = (url: URL) => {
  const domain = registrableDomain(url);

  if (!domain || domain === url.hostname.toLowerCase()) return null;

  return `${url.protocol}//${domain}${url.port ? `:${url.port}` : ''}`;
};

export const sameSite = (url: URL, site: URL) => {
  if (url.origin === site.origin) return true;

  const domain = registrableDomain(url);

  return domain !== null && url.protocol === site.protocol && domain === registrableDomain(site);
};
