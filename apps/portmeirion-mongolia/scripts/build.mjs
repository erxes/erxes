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
const { renderPage, collectionPages } = await import(pathToFileURL(prerender).href);
const entry = Object.entries(client.metafile.outputs).find(([, metadata]) => metadata.entryPoint === 'src/main.tsx');
if (!entry?.[1].cssBundle) throw new Error('Missing storefront bundle');

const asset = (path) => '/' + path.slice('dist/'.length);
const escape = (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const name = 'Portmeirion Mongolia';
const description = 'Discover timeless porcelain, distinctive collections and beautiful details that make every moment at home special.';
const clock = Date.now();
const privatePaths = new Set(['/checkout', '/shopping-cart', '/account', '/accounts/orders', '/wishlist', '/404']);
const pages = [
  ...Object.entries({
    '/': name, '/products': 'Бүх бүтээгдэхүүн', '/category': 'Ангилал',
    '/posts': 'Зөвлөгөө, мэдээ', '/videos': 'Portmeirion Films', '/about': 'Бидний тухай',
    '/info': 'Хүргэлт, төлбөр, холбоо барих', '/contact': 'Холбоо барих', '/faq': 'Түгээмэл асуулт',
    '/checkout': 'Захиалгын лавлагаа', '/shopping-cart': 'Таны сагс', '/account': 'Миний бүртгэл',
    '/accounts/orders': 'Захиалгын түүх', '/collections': 'The Collections', '/gifts': 'Thoughtful Gifting', '/lifestyle': 'Set the Scene', '/wishlist': 'Wishlist', '/saled-products': 'Урамшуулал', '/404': 'Хуудас олдсонгүй',
  }).map(([path, title]) => ({ path, title })),
  ...collectionPages,
];

function document(page) {
  const title = page.path === '/' ? `${name} · The Art of Beautiful Living` : `${page.title} · ${name}`;
  const noIndex = process.env.VERCEL_ENV === 'preview' || privatePaths.has(page.path);
  return `<!doctype html>
<html lang="mn"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#f8f5ea">
${noIndex ? '<meta name="robots" content="noindex, nofollow">' : ''}
<title>${escape(title)}</title>
<meta name="description" content="${escape((page.description || description).slice(0, 170))}">
<meta property="og:title" content="${escape(title)}">
<meta property="og:locale" content="mn_MN">
<meta property="og:image" content="${escape(page.image || 'https://cdn.zochil.shop/fc52dc15-01e7-4578-b5ca-4ee04569e54f.jpg')}">
<link rel="icon" type="image/webp" href="/media/logo.webp">
<link rel="preload" href="/fonts/playfair-latin.woff2" as="font" type="font/woff2" crossorigin>
${page.path === '/' ? '<link rel="preload" href="/media/botanic.webp" media="(min-width: 721px)" as="image" fetchpriority="high">' : ''}
<link rel="stylesheet" href="${asset(entry[1].cssBundle)}">
</head><body>
<div id="root" data-path="${page.path}" data-clock="${clock}">${renderPage(page.path, clock)}</div>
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
  const result = await server.serve({ servedir: outdir, host: '127.0.0.1', port: 4213 });
  console.log(`Portmeirion · http://${result.host}:${result.port}`);
}
console.log(`Rendered ${pages.length} storefront pages.`);