import { type ArticleData, extractFromHtml } from '@extractus/article-extractor';
import { ASSISTANT_TEXT_MAX, AssistantDocumentType } from '@erxes/core-contract';
import { NodeHtmlMarkdown } from 'node-html-markdown';
import { publicLinkUrl } from '~/lib/outbound';
import { DOCUMENT_FORMATS } from '~/modules/assistant/attachments';
import { documentText, NO_TEXT } from '~/modules/assistant/documentText';
import { BROWSER, getPage, type Page } from './getPage';

const ACCEPT =
  'text/html,application/xhtml+xml,text/plain;q=0.9,application/pdf;q=0.8,application/json;q=0.7,*/*;q=0.5';

const MEDIA = ['img', 'picture', 'svg', 'video', 'audio', 'iframe', 'figure'];

const HTML = new Set(['text/html', 'application/xhtml+xml']);

const TEXT = /^(text\/|application\/(json|xml|[\w.+-]+\+(json|xml))$)/;

const DESCRIPTION_CHARS = 300;

export class UnreadablePage extends Error {}

const NO_META = {
  description: null,
  siteName: null,
  image: null,
  favicon: null,
  published: null,
  ttr: null,
};

const textOr = (value: string | undefined, max?: number) => value?.trim().slice(0, max) || null;

const linkOr = async (value: string | undefined, base: string) =>
  (value && (await publicLinkUrl(value, base))?.href) || null;

const metaOf = async (article: ArticleData | null, base: string) => {
  const [image, favicon] = await Promise.all([
    linkOr(article?.image, base),
    linkOr(article?.favicon, base),
  ]);

  return {
    description: textOr(article?.description, DESCRIPTION_CHARS),
    siteName: textOr(article?.source),
    image,
    favicon,
    published: textOr(article?.published),
    ttr:
      article?.ttr && Number.isFinite(article.ttr) && article.ttr > 0
        ? Math.round(article.ttr)
        : null,
  };
};

const fromHtml = async (page: Page) => {
  const html = page.text();

  const article = await extractFromHtml(html, page.url, {
    contentLengthThreshold: 0,
    descriptionLengthThreshold: 1,
  });

  return {
    title: article?.title ?? '',
    text: NodeHtmlMarkdown.translate(article?.content ?? html, { ignore: MEDIA }),
    ...(await metaOf(article, page.url)),
  };
};

const contentOf = async (page: Page) => {
  if (HTML.has(page.mimeType)) return fromHtml(page);

  if (TEXT.test(page.mimeType)) return { title: '', text: page.text(), ...NO_META };

  const document = AssistantDocumentType.safeParse(page.mimeType);

  if (document.success) {
    const read = await documentText(
      page.bytes,
      DOCUMENT_FORMATS[document.data],
      ASSISTANT_TEXT_MAX,
    );

    return { title: '', text: read.scanned ? NO_TEXT : read.text, ...NO_META };
  }

  throw new UnreadablePage(`A ${page.mimeType || 'file'} page can't be read as text`);
};

export const readPage = async (url: string) => {
  const first = await getPage(url, { accept: ACCEPT });

  const page =
    first.status === 401 || first.status === 403
      ? await getPage(url, { accept: ACCEPT, userAgent: BROWSER })
      : first;

  if (page.status >= 400) throw new UnreadablePage(`The page answered ${page.status}`);

  const { text, ...meta } = await contentOf(page);
  const content = text.trim();

  return {
    url: page.url,
    ...meta,
    content: content.slice(0, ASSISTANT_TEXT_MAX),
    truncated: content.length > ASSISTANT_TEXT_MAX,
  };
};
