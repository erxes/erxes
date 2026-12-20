import { ASSISTANT_DOCUMENT_FORMATS } from '@erxes/core-db/assistantEnums';
import {
  type OfficeAttachment,
  OfficeParser,
  type OfficeParserConfig,
  OfficeWarningType,
} from 'officeparser';
import { parentPort, workerData } from 'node:worker_threads';
import { z } from 'zod';

const DocumentJob = z.object({
  bytes: z.instanceof(Uint8Array),
  format: z.enum(ASSISTANT_DOCUMENT_FORMATS),
  maxChars: z.int().min(1),
});

export type DocumentJob = z.infer<typeof DocumentJob>;

export type DocumentFormat = DocumentJob['format'];

export type ScannedPdfImage = { mimeType: 'image/png' | 'image/jpeg'; data: string };

type DocumentResult =
  | {
      ok: true;
      text: string;
      truncated: boolean;
      scanned: boolean;
      images: ScannedPdfImage[];
      omittedImages: number;
      omittedPages: number;
    }
  | { ok: false; code: string };

const LIMITS = {
  maxUncompressedBytes: 32 * 1024 * 1024,
  maxZipEntries: 2000,
  maxTableCells: 200_000,
  maxXmlElements: 250_000,
};

const MAX_SCAN_PAGES = 8;

const MAX_SCAN_IMAGES = 8;

const MAX_IMAGE_BASE64_CHARS = 4_000_000;

const MAX_TOTAL_IMAGE_BASE64_CHARS = 12_000_000;

/** A page scanned at 300 dpi (A4, Letter, Legal) or a 12 megapixel phone photo fits. */
const MAX_SCAN_IMAGE_PIXELS = 16_000_000;

/** The name officeparser gives a picture a page draws; a file embedded in the PDF keeps its own. */
const PAGE_IMAGE = /^pdf_image_p\d+_\d+\.(?:jpg|png)$/;

const configFor = (format: DocumentFormat): OfficeParserConfig => ({
  fileType: format,
  allowRemoteAssets: false,
  ocr: false,
  extractAttachments: false,
  includeRawContent: false,
  ignoreComments: true,
  ignoreNotes: true,
  decompressionLimits: LIMITS,
  pdfParserConfig: { separateProcess: false },
});

const codeOf = (error: unknown) => {
  if (typeof error !== 'object' || error === null || !('officeIssue' in error)) return 'UNREADABLE';

  const issue = error.officeIssue;

  return typeof issue === 'object' &&
    issue !== null &&
    'code' in issue &&
    typeof issue.code === 'string'
    ? issue.code
    : 'UNREADABLE';
};

const collectScannedImages = (attachments: readonly OfficeAttachment[]) => {
  const images: ScannedPdfImage[] = [];
  let totalChars = 0;
  let omittedImages = 0;

  for (const attachment of attachments) {
    if (attachment.type !== 'image' || !PAGE_IMAGE.test(attachment.name)) continue;

    const mimeType =
      attachment.mimeType === 'image/png' || attachment.mimeType === 'image/jpeg'
        ? attachment.mimeType
        : null;

    const fits =
      mimeType !== null &&
      attachment.data.length > 0 &&
      attachment.data.length <= MAX_IMAGE_BASE64_CHARS &&
      images.length < MAX_SCAN_IMAGES &&
      totalChars + attachment.data.length <= MAX_TOTAL_IMAGE_BASE64_CHARS;

    if (!fits || mimeType === null) {
      omittedImages += 1;
      continue;
    }

    images.push({ mimeType, data: attachment.data });
    totalChars += attachment.data.length;
  }

  return { images, omittedImages };
};

const NO_IMAGES = { images: [], omittedImages: 0, omittedPages: 0 };

const extractScannedImages = async (bytes: Uint8Array) => {
  try {
    const ast = await OfficeParser.parseOffice(Buffer.from(bytes), {
      ...configFor('pdf'),
      extractAttachments: true,
      pdfParserConfig: {
        separateProcess: false,
        pageRange: `1-${MAX_SCAN_PAGES}`,
        maxImagePixels: MAX_SCAN_IMAGE_PIXELS,
      },
    });

    const { images, omittedImages } = collectScannedImages(ast.attachments);

    // A picture the parser could not hand over (too many pixels, damaged) never becomes an attachment.
    const skipped = ast.warnings.filter(
      (warning) => warning.code === OfficeWarningType.IMAGE_EXTRACTION_FAILED,
    ).length;

    return {
      images,
      omittedImages: omittedImages + skipped,
      omittedPages: Math.max(0, (ast.metadata.pages ?? 0) - MAX_SCAN_PAGES),
    };
  } catch {
    return NO_IMAGES;
  }
};

const parseDocument = async ({ bytes, format, maxChars }: DocumentJob): Promise<DocumentResult> => {
  try {
    const ast = await OfficeParser.parseOffice(Buffer.from(bytes), configFor(format));
    const { value } = await ast.to(format === 'xlsx' ? 'csv' : 'text');
    const text = typeof value === 'string' ? value.trim() : '';

    const scanned =
      !text &&
      ast.warnings.some((warning) => warning.code === OfficeWarningType.PDF_NO_TEXT_EXTRACTED);

    const extracted = format === 'pdf' && scanned ? await extractScannedImages(bytes) : NO_IMAGES;

    return {
      ok: true,
      text: text.slice(0, maxChars),
      truncated: text.length > maxChars,
      scanned,
      ...extracted,
    };
  } catch (error) {
    return { ok: false, code: codeOf(error) };
  }
};

void parseDocument(DocumentJob.parse(workerData)).then((result) =>
  parentPort?.postMessage(result, []),
);
