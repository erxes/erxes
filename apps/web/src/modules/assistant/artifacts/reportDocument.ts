import { type AssistantArtifactFormat, REPORT_POLICY, REPORT_STYLE } from '@erxes/core-contract';

export type ColorScheme = 'light' | 'dark' | 'light dark';

/** A file drawn as a page: a report, or the plain HTML a report was before. */
export const isPage = (format: AssistantArtifactFormat) => format === 'report' || format === 'html';

export const HEIGHT_MESSAGE = 'erxesReportHeight';

const SIZER = `new ResizeObserver(() => parent.postMessage({ ${HEIGHT_MESSAGE}: document.documentElement.scrollHeight }, '*')).observe(document.documentElement);`;

export const escapeHtml = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

export const reportDocument = (
  title: string,
  body: string,
  scheme: ColorScheme,
  sizerNonce?: string,
) =>
  [
    '<!doctype html>',
    `<html lang="${escapeHtml(document.documentElement.lang || 'en')}">`,
    '<head><meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${REPORT_POLICY}${sizerNonce ? `; script-src 'nonce-${sizerNonce}'` : ''}">`,
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<base target="_blank">',
    `<title>${escapeHtml(title)}</title>`,
    `<style>:root { color-scheme: ${scheme}; }${REPORT_STYLE}</style>`,
    ...(sizerNonce ? [`<script nonce="${sizerNonce}">${SIZER}</script>`] : []),
    '</head>',
    `<body>${body}</body>`,
    '</html>',
  ].join('\n');
