import { build, context } from 'esbuild';
import { cp, mkdir, realpath, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { uiRoot } from './prepare-ui.mjs';

const root = await realpath(fileURLToPath(new URL('../', import.meta.url)));
const outdir = resolve(root, 'dist');
const prerender = resolve(root, '.cache/prerender.cjs');
const serve = process.argv.includes('--serve');
const previous = await realpath(outdir).catch((error) => {
  if (error.code !== 'ENOENT') throw error;
  return null;
});
if (previous) {
  if (previous !== outdir) throw new Error('The build output resolves outside the expected dist folder');
  await rm(outdir, { recursive: true });
}
await mkdir(outdir, { recursive: true });
await cp(resolve(root, 'public'), outdir, { recursive: true });

const common = {
  absWorkingDir: root, bundle: true, jsx: 'automatic', tsconfigRaw: { compilerOptions: {} },
  alias: { 'erxes-ui': uiRoot }, define: { 'process.env.NODE_ENV': '"production"' },
};
const options = {
  ...common, entryPoints: ['src/main.tsx'], entryNames: 'assets/[name]-[hash]',
  outdir, format: 'esm', target: 'es2022', minify: true, metafile: true, external: ['/fonts/*', '/media/*'],
};
const client = await build(options);
await build({
  ...common, entryPoints: ['src/prerender.tsx'], outfile: prerender,
  platform: 'node', packages: 'external', format: 'cjs',
});
const { renderPage, collectionPages, schema, safeJson } = await import(pathToFileURL(prerender).href);
const entry = Object.entries(client.metafile.outputs).find(([, metadata]) => metadata.entryPoint === 'src/main.tsx');
if (!entry?.[1].cssBundle) throw new Error('Missing storefront bundle');

const asset = (path) => '/' + path.slice('dist/'.length);
const escape = (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const name = 'S cosmetics';
const description = 'Дэлхийн гоо сайхны брэндүүдийг нэг дороос. Нүүр будалт, арьс болон үс арчилгаа.';
const clock = Date.now();
const privatePaths = new Set(['/checkout', '/shopping-cart', '/account', '/accounts/orders', '/wishlist', '/404']);
const pages = [
  ...Object.entries({
    '/': name, '/products': 'Бүх бүтээгдэхүүн', '/category': 'Ангилал',
    '/about': 'Бидний тухай',
    '/info': 'Хүргэлт, төлбөр, холбоо барих', '/contact': 'Холбоо барих', '/faq': 'Түгээмэл асуулт',
    '/checkout': 'Захиалгын лавлагаа', '/shopping-cart': 'Таны сагс', '/account': 'Миний бүртгэл',
    '/accounts/orders': 'Захиалгын түүх', '/brands': 'Манай брэндүүд',  '/saled-products': 'Урамшуулал', '/404': 'Хуудас олдсонгүй',
  }).map(([path, title]) => ({ path, title })),
  ...collectionPages,
];

function document(page) {
  const title = page.path === '/' ? `${name} · Гоо сайхан, арьс арчилгаа` : `${page.title} · ${name}`;
  const noIndex = process.env.VERCEL_ENV === 'preview' || privatePaths.has(page.path);
  return `<!doctype html>
<html lang="mn"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#4a352f">
${noIndex ? '<meta name="robots" content="noindex, nofollow">' : ''}
<title>${escape(title)}</title>
<meta name="description" content="${escape((page.description || description).slice(0, 170))}">
<meta property="og:title" content="${escape(title)}">
<meta property="og:locale" content="mn_MN">
<meta property="og:image" content="${escape(page.image || 'https://cdn.zochil.shop/02623db0-7362-427c-a497-9d43e7a99e7d.jpg')}">
<link rel="icon" type="image/webp" href="/media/s-cosmetics.webp">
<link rel="preload" href="/fonts/inter-cyrillic.woff2" as="font" type="font/woff2" crossorigin>
${page.path === '/' ? '<link rel="preload" href="/fonts/lora-normal-latin.woff2" as="font" type="font/woff2" crossorigin>' : ''}
<link rel="stylesheet" href="/fonts/lora.css">
<link rel="stylesheet" href="${asset(entry[1].cssBundle)}">
${page.product && !noIndex ? '<script type="application/ld+json">' + schema(page.product, clock) + '</script>' : ''}
</head><body>
<div id="root" data-path="${page.path}" data-clock="${clock}">${renderPage(page.path, clock, page.detail)}</div>
${page.detail ? '<script type="application/json" id="product-detail-data">' + safeJson(page.detail) + '</script>' : ''}
<noscript>Хайлт болон сагсыг ашиглахын тулд JavaScript идэвхжүүлнэ үү.</noscript>
<script type="module" src="${asset(entry[0])}"></script>
</body></html>`;
}

for (const page of pages) {
  const file = resolve(outdir, page.path === '/' ? 'index.html' : `.${page.path}.html`);
  await mkdir(resolve(file, '..'), { recursive: true });
  const markup = document(page);
  await writeFile(file, markup);
  if (serve && page.path !== '/') {
    const directory = resolve(outdir, `.${page.path}`);
    await mkdir(directory, { recursive: true });
    await writeFile(resolve(directory, 'index.html'), markup);
  }
}

const archive = spawnSync('tar', [
  '-czf', resolve(outdir, 'source.tar.gz'), 'src', 'scripts', 'data', 'public', 'vendor',
  'package.json', 'pnpm-lock.yaml', 'tsconfig.json', 'eslint.config.mjs', 'vercel.json', 'AGENTS.md', 'README.md', 'LICENSE.md',
], { cwd: root, stdio: 'inherit' });
if (archive.error) throw archive.error;
if (archive.status !== 0) throw new Error('Could not archive corresponding source');

if (serve) {
  const server = await context(options);
  const result = await server.serve({ servedir: outdir, host: '127.0.0.1', port: 4224 });
  console.log(`S cosmetics · http://${result.host}:${result.port}`);
}
console.log(`Rendered ${pages.length} storefront pages.`);